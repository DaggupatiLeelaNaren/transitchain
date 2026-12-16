import mongoose from 'mongoose';
import { config } from '../config/env.js';
import {
  Provider,
  City,
  Location,
  Stop,
  Route
} from '../models/Transport.js';

/**
 * Idempotent reference-data seed for the Hyderabad prototype.
 *
 * This script deliberately does NOT:
 * - create or modify user accounts or passwords;
 * - create fake bookings or tickets;
 * - drop indexes or delete existing records;
 * - create fake live vehicle positions;
 * - claim that operator booking/tracking integrations are connected.
 *
 * Real GTFS timetable data must be imported separately before these
 * directory records can be treated as live schedules.
 */
export async function seedDatabase() {
  await mongoose.connect(config.mongoUri);
  console.log('[Seed] Connected to MongoDB.');

  const city = await City.findOneAndUpdate(
    { name: 'Hyderabad' },
    {
      $setOnInsert: {
        name: 'Hyderabad',
        state: 'Telangana',
        country: 'India',
        centerCoordinates: { lat: 17.385, lon: 78.4867 },
        active: true
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const providers = [
    {
      name: 'Telangana State Road Transport Corporation',
      code: 'TGSRTC',
      transportModes: ['bus'],
      contactEmail: 'support@tgsrtc.telangana.gov.in',
      coverageArea: 'Telangana & Hyderabad Metropolitan Region',
      feedKey: 'tgsrtc'
    },
    {
      name: 'Hyderabad Metro Rail Limited',
      code: 'HMRL',
      transportModes: ['metro'],
      contactEmail: 'contact@ltmetro.com',
      coverageArea: 'Hyderabad Metro Rail Network',
      feedKey: 'hmrl'
    }
  ];

  const providerByCode = {};
  for (const provider of providers) {
    providerByCode[provider.code] = await Provider.findOneAndUpdate(
      { code: provider.code },
      {
        $setOnInsert: {
          ...provider,
          status: 'active',
          bookingSupported: false,
          trackingSupported: false
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  const locations = [
    {
      name: 'Indira Nagar - Gachibowli',
      category: 'residential',
      coordinates: { lat: 17.4435, lon: 78.3582 },
      address: 'Near Gachibowli Stadium Road, Hyderabad, Telangana'
    },
    {
      name: 'KPHB Colony',
      category: 'commercial',
      coordinates: { lat: 17.4975, lon: 78.4014 },
      address: 'Kukatpally Housing Board Colony, Hyderabad, Telangana'
    },
    {
      name: 'Raidurg Metro Station',
      category: 'station',
      coordinates: { lat: 17.4374, lon: 78.3798 },
      address: 'Hitec City Phase 2, Hyderabad, Telangana'
    },
    {
      name: 'Ameerpet Interchange Station',
      category: 'station',
      coordinates: { lat: 17.4344, lon: 78.4482 },
      address: 'Ameerpet Junction, Hyderabad, Telangana'
    }
  ];

  for (const location of locations) {
    await Location.updateOne(
      { name: location.name },
      {
        $setOnInsert: {
          ...location,
          cityId: city._id
        }
      },
      { upsert: true, setDefaultsOnInsert: true }
    );
  }

  const stops = [
    { externalStopId: 'tgsrtc_indiranagar', name: 'Indira Nagar - Gachibowli Bus Stop', feedKey: 'tgsrtc', mode: 'bus', coordinates: { lat: 17.4435, lon: 78.3582 } },
    { externalStopId: 'tgsrtc_gachibowli_orr', name: 'Gachibowli ORR Junction Bus Stop', feedKey: 'tgsrtc', mode: 'bus', coordinates: { lat: 17.4401, lon: 78.3615 } },
    { externalStopId: 'tgsrtc_biodiversity', name: 'Biodiversity Park Bus Stop', feedKey: 'tgsrtc', mode: 'bus', coordinates: { lat: 17.4385, lon: 78.3789 } },
    { externalStopId: 'tgsrtc_raidurg_bus', name: 'Raidurg Bus Stop', feedKey: 'tgsrtc', mode: 'bus', coordinates: { lat: 17.4362, lon: 78.3772 } },
    { externalStopId: 'hmrl_raidurg', name: 'Raidurg Metro Station', feedKey: 'hmrl', mode: 'metro', coordinates: { lat: 17.4374, lon: 78.3798 } },
    { externalStopId: 'hmrl_hiteccity', name: 'Hitec City Metro Station', feedKey: 'hmrl', mode: 'metro', coordinates: { lat: 17.4474, lon: 78.3768 } },
    { externalStopId: 'hmrl_ameerpet_b', name: 'Ameerpet Metro Station (Blue Line)', feedKey: 'hmrl', mode: 'metro', coordinates: { lat: 17.4344, lon: 78.4482 } },
    { externalStopId: 'hmrl_ameerpet_r', name: 'Ameerpet Metro Station (Red Line)', feedKey: 'hmrl', mode: 'metro', coordinates: { lat: 17.4344, lon: 78.4482 } },
    { externalStopId: 'hmrl_kphb', name: 'KPHB Colony Metro Station', feedKey: 'hmrl', mode: 'metro', coordinates: { lat: 17.4975, lon: 78.4014 } },
    { externalStopId: 'tgsrtc_kphb_bus', name: 'KPHB Colony Bus Stop', feedKey: 'tgsrtc', mode: 'bus', coordinates: { lat: 17.4968, lon: 78.4005 } },
    { externalStopId: 'hmrl_jntu', name: 'JNTU College Metro Station', feedKey: 'hmrl', mode: 'metro', coordinates: { lat: 17.5025, lon: 78.3921 } },
    { externalStopId: 'hmrl_secunderabad', name: 'Secunderabad East Metro Station', feedKey: 'hmrl', mode: 'metro', coordinates: { lat: 17.4399, lon: 78.5032 } }
  ];

  for (const stop of stops) {
    const provider = providerByCode[stop.feedKey === 'tgsrtc' ? 'TGSRTC' : 'HMRL'];
    await Stop.updateOne(
      { feedKey: stop.feedKey, externalStopId: stop.externalStopId },
      {
        $setOnInsert: {
          ...stop,
          providerId: provider._id,
          active: true
        }
      },
      { upsert: true, setDefaultsOnInsert: true }
    );
  }

  const routeDefinitions = [
    { feedKey: 'tgsrtc', externalRouteId: 'bus_195w', routeShortName: '195W', routeLongName: 'Indira Nagar to JNTU via KPHB (prototype route)', routeType: 3, mode: 'bus' },
    { feedKey: 'tgsrtc', externalRouteId: 'bus_113', routeShortName: '113F', routeLongName: 'Indira Nagar to Raidurg Metro (prototype feeder route)', routeType: 3, mode: 'bus' },
    { feedKey: 'tgsrtc', externalRouteId: 'bus_216', routeShortName: '216', routeLongName: 'Mehdipatnam to KPHB via Kondapur (prototype route)', routeType: 3, mode: 'bus' },
    { feedKey: 'tgsrtc', externalRouteId: 'bus_10h', routeShortName: '10H', routeLongName: 'Secunderabad to KPHB via Ameerpet (prototype route)', routeType: 3, mode: 'bus' },
    { feedKey: 'hmrl', externalRouteId: 'metro_blue', routeShortName: 'Blue Line', routeLongName: 'Raidurg to Secunderabad (prototype line)', routeType: 1, mode: 'metro' },
    { feedKey: 'hmrl', externalRouteId: 'metro_red', routeShortName: 'Red Line', routeLongName: 'Miyapur to MGBS (prototype line)', routeType: 1, mode: 'metro' }
  ];

  for (const route of routeDefinitions) {
    const provider = providerByCode[route.feedKey === 'tgsrtc' ? 'TGSRTC' : 'HMRL'];
    await Route.updateOne(
      { feedKey: route.feedKey, externalRouteId: route.externalRouteId },
      {
        $setOnInsert: {
          ...route,
          providerId: provider._id,
          active: true
        }
      },
      { upsert: true, setDefaultsOnInsert: true }
    );
  }

  const [providerCount, locationCount, stopCount, routeCount] = await Promise.all([
    Provider.countDocuments(),
    Location.countDocuments(),
    Stop.countDocuments(),
    Route.countDocuments()
  ]);

  console.log('[Seed] Hyderabad reference data ready.');
  console.log(JSON.stringify({
    city: city.name,
    providers: providerCount,
    locations: locationCount,
    stops: stopCount,
    routes: routeCount,
    note: 'Prototype directory data only; no real timetable, booking, or live tracking integration was seeded.'
  }));
}

if (process.argv[1]?.endsWith('seed.js')) {
  seedDatabase()
    .then(() => mongoose.disconnect())
    .then(() => process.exit(0))
    .catch(async (error) => {
      console.error('[Seed Error]', error.message);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    });
}
