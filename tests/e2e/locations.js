// The locations in the test build of the extension, in place of
// src/utils/freeLocations.js (which every real build rewrites from the API).
// The server names lead nowhere: the tests answer for them on this machine.
const locations = {
  ams: {
    city: 'Amsterdam',
    cityCode: 'ams',
    country: 'Netherlands',
    countryCode: 'nl',
    latitude: 52.3891,
    longitude: 4.9302,
    hosts: [
      { hostname: 'ams-1.vpn.test' },
      { hostname: 'ams-2.vpn.test' },
      { hostname: 'ams-3.vpn.test' },
    ],
  },
  sgp: {
    city: 'Singapore',
    cityCode: 'sgp',
    country: 'Singapore',
    countryCode: 'sg',
    latitude: 1.314,
    longitude: 103.6831,
    ratingPrompt: true,
    hosts: [{ hostname: 'sgp-1.vpn.test' }, { hostname: 'sgp-2.vpn.test' }],
  },
  lax: {
    city: 'Los Angeles',
    cityCode: 'lax',
    country: 'United States',
    countryCode: 'us',
    latitude: 34.0609,
    longitude: -118.2471,
    hosts: [{ hostname: 'lax-1.vpn.test' }, { hostname: 'lax-2.vpn.test' }],
  },
  syd: {
    city: 'Sydney',
    cityCode: 'syd',
    country: 'Australia',
    countryCode: 'au',
    isPremium: true,
  },
  nrt: {
    city: 'Tokyo',
    cityCode: 'nrt',
    country: 'Japan',
    countryCode: 'jp',
    isPremium: true,
  },
}

// What the API sends a paying user: servers for every location.
export const premiumLocations = {
  ...locations,
  syd: {
    city: 'Sydney',
    cityCode: 'syd',
    country: 'Australia',
    countryCode: 'au',
    latitude: -33.8678,
    longitude: 151.2073,
    hosts: [{ hostname: 'syd-1.vpn.test' }],
  },
  nrt: {
    city: 'Tokyo',
    cityCode: 'nrt',
    country: 'Japan',
    countryCode: 'jp',
    latitude: 35.6895,
    longitude: 139.6917,
    hosts: [{ hostname: 'nrt-1.vpn.test' }, { hostname: 'nrt-2.vpn.test' }],
  },
}

export default locations
