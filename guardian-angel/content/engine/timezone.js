/**
 * GUARDIAN ANGEL — TIMEZONE ENGINE
 * Pure logic for time conversion and flight rule evaluation.
 * ZERO UI dependencies. ZERO external libraries.
 */

// Month map for "D Mon YYYY" format
const MONTHS = {
  "Jan": 0, "Feb": 1, "Mar": 2, "Apr": 3, "May": 4, "Jun": 5,
  "Jul": 6, "Aug": 7, "Sep": 8, "Oct": 9, "Nov": 10, "Dec": 11
};

/**
 * Parses various date string formats into [year, monthIndex, day]
 * Supported: "DD/MM/YYYY", "YYYY-MM-DD", "D Mon YYYY"
 */
function parseDateParts(dateStr) {
  if (!dateStr) return null;
  dateStr = dateStr.trim();

  // DD/MM/YYYY
  if (dateStr.match(/^\d{2}\/\d{2}\/\d{4}$/)) {
    const [d, m, y] = dateStr.split('/').map(Number);
    return [y, m - 1, d];
  }

  // YYYY-MM-DD
  if (dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return [y, m - 1, d];
  }

  // D Mon YYYY (e.g., "15 Mar 2025" or "5 Mar 2025")
  const parts = dateStr.split(' ');
  if (parts.length === 3) {
    const d = parseInt(parts[0], 10);
    const m = MONTHS[parts[1]]; // "Mar" -> 2
    const y = parseInt(parts[2], 10);
    if (!isNaN(d) && m !== undefined && !isNaN(y)) {
      return [y, m, d];
    }
  }

  return null;
}

/**
 * Converts a flight's local departure time to UTC timestamp.
 * 
 * @param {string} dateStr - "DD/MM/YYYY", "YYYY-MM-DD", or "D Mon YYYY"
 * @param {string} timeStr - "HH:MM" (24h)
 * @param {string} iataCode - Origin airport code (e.g., "TLV")
 * @param {Object} airportsMap - { "TLV": "Asia/Jerusalem", ... }
 * @returns {number|null} UTC timestamp in ms, or null if invalid/unknown
 */
export function convertToUTC(dateStr, timeStr, iataCode, airportsMap) {
  try {
    const timeZone = airportsMap[iataCode];
    if (!timeZone) {
      console.warn(`[Guardian Angel] Unknown timezone for airport: ${iataCode}`);
      return null;
    }

    const dateParts = parseDateParts(dateStr);
    if (!dateParts) {
      console.warn(`[Guardian Angel] Invalid date format: ${dateStr}`);
      return null;
    }

    const [year, month, day] = dateParts;
    const [hour, minute] = timeStr.split(':').map(Number);

    if (isNaN(hour) || isNaN(minute)) return null;

    // 1. Create a naive UTC date with the given components
    // We treat the input time as if it were UTC initially
    const naiveUTC = Date.UTC(year, month, day, hour, minute, 0);

    // 2. Format this naive UTC date into parts using the target timezone
    // to see what time it *would* be if that UTC timestamp were in the target zone.
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
      hour12: false
    });

    const parts = formatter.formatToParts(naiveUTC);
    const getPart = (type) => parseInt(parts.find(p => p.type === type).value, 10);

    // 3. Calculate the offset between the naive UTC components and the formatted components
    // Example: We want 10:00. Naive UTC is 10:00.
    // In UTC+2, 10:00 UTC is actually 12:00 local.
    // So distinctFromActual = 12:00 - 10:00 = +2 hours.
    // To get back to 10:00 local, we need to subtract 2 hours from our naive UTC timestamp.
    
    // We construct a UTC date from the *formatted* parts to compare apples to apples (UTC vs UTC representation of components)
    const yearActual = getPart('year');
    const monthActual = getPart('month') - 1;
    const dayActual = getPart('day');
    
    // Handle midnight wrap-around (24:00 is sometimes returned as 24 or 0 next day)
    let hourActual = getPart('hour');
    if (hourActual === 24) hourActual = 0;
    
    const minuteActual = getPart('minute');

    const actualInUTC = Date.UTC(yearActual, monthActual, dayActual, hourActual, minuteActual, 0);
    const diff = actualInUTC - naiveUTC;

    // 4. Apply the inverse of the diff to get the correct UTC timestamp
    const correctUTC = naiveUTC - diff;

    return correctUTC;
  } catch (e) {
    console.error('[Guardian Angel] Timezone conversion error:', e);
    return null;
  }
}

/**
 * Converts a UTC timestamp back to the airport's local wall time.
 * 
 * @param {number} utcMs - UTC timestamp
 * @param {string} iataCode 
 * @param {Object} airportsMap 
 * @returns {{ date: string, time: string } | null}
 */
export function getLocalTimeFromUTC(utcMs, iataCode, airportsMap) {
  try {
    const timeZone = airportsMap[iataCode];
    if (!timeZone) return null;

    const formatter = new Intl.DateTimeFormat('en-GB', { // en-GB uses DD/MM/YYYY
      timeZone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', 
      hour12: false
    });

    // format is "DD/MM/YYYY, HH:MM"
    const parts = formatter.formatToParts(utcMs);
    const getVal = (type) => parts.find(p => p.type === type).value;

    return {
      date: `${getVal('day')}/${getVal('month')}/${getVal('year')}`,
      time: `${getVal('hour')}:${getVal('minute')}`
    };
  } catch (e) {
    console.error('[Guardian Angel] Local time conversion error:', e);
    return null;
  }
}

/**
 * Calculates hours remaining until departure.
 * 
 * @param {number} departureUTC 
 * @param {number} nowUTC 
 * @returns {number} hours (float). Negative if in past.
 */
export function hoursUntilDeparture(departureUTC, nowUTC) {
  return (departureUTC - nowUTC) / 3600000;
}

/**
 * Calculates the exact UTC and local time when the free check-in window opens.
 * 
 * @param {number} departureUTC 
 * @param {number} freeWindowHours 
 * @param {string} iataCode 
 * @param {Object} airportsMap 
 * @returns {{ utcMs: number, localDate: string, localTime: string }}
 */
export function freeWindowOpensAt(departureUTC, freeWindowHours, iataCode, airportsMap) {
  const openUTC = departureUTC - (freeWindowHours * 3600000);
  const local = getLocalTimeFromUTC(openUTC, iataCode, airportsMap);
  
  return {
    utcMs: openUTC,
    localDate: local ? local.date : '?',
    localTime: local ? local.time : '?'
  };
}

/*
TESTING EXAMPLE (Mental Model Verify):

Flight: Wizz Air W6 2137
Departs: BUD (Budapest) at 06:30 on 15/03/2025
BUD timezone: Europe/Budapest (UTC+1 in March, no DST yet if before last Sunday, assume standard UTC+1)
Target Local Time: 2025-03-15T06:30:00+01:00

1. parseDateParts("15/03/2025") -> [2025, 2, 15]
2. naiveUTC = Date.UTC(2025, 2, 15, 6, 30) -> 1742020200000 (corresponds to 06:30 UTC)
3. formatToParts(naiveUTC, "Europe/Budapest")
   06:30 UTC in Budapest is 07:30 Local
   actualInUTC (constructed from 07:30) > naiveUTC (constructed from 06:30) by 1 hour (3600000ms)
4. diff = +3600000
5. correctUTC = naiveUTC - diff = 1742020200000 - 3600000 = 1742016600000
   1742016600000 is 2025-03-15T05:30:00Z
   2025-03-15T05:30:00Z + 1h = 2025-03-15T06:30:00 Local. Correct.

Free Window (24h):
openUTC = 1742016600000 - (24 * 3600000) = 1741930200000 (2025-03-14T05:30:00Z)
getLocalTimeFromUTC(1741930200000, "BUD") -> 2025-03-14 06:30. Correct.
*/
