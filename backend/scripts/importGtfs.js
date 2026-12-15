import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import AdmZip from 'adm-zip';
import csv from 'csv-parser';
import { Readable } from 'node:stream';

import { config } from '../config/env.js';
import {
  GtfsFeed,
  GtfsAgency,
  GtfsStop,
  GtfsRoute,
  GtfsTrip,
  GtfsStopTime,
  GtfsCalendar,
  GtfsCalendarDate,
  GtfsShapePoint,
  GtfsTransfer,
  FeedImportLog
} from '../models/Gtfs.js';

const BATCH_SIZE = 1000;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (!value || value.startsWith('--')) {
      throw new Error(`Missing value for --${key}`);
    }
    args[key] = value;
    i += 1;
  }
  return args;
}

function cleanRow(row) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key.replace(/^\\uFEFF/, '').trim(),
      typeof value === 'string' ? value.trim() : value
    ])
  );
}

function numberOr(value, fallback = undefined) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`Invalid numeric GTFS value: ${value}`);
  return parsed;
}

function getEntry(zip, filename, required = false) {
  const entry = zip.getEntry(filename)
    || zip.getEntries().find((item) => item.entryName.endsWith(`/${filename}`));
  if (!entry && required) throw new Error(`GTFS archive is missing required file: ${filename}`);
  return entry || null;
}

async function readCsv(zip, filename, required = false) {
  const entry = getEntry(zip, filename, required);
  if (!entry) return [];

  const rows = [];
  const parser = Readable.from([entry.getData()]).pipe(csv());
  for await (const rawRow of parser) rows.push(cleanRow(rawRow));
  return rows;
}

async function forEachCsv(zip, filename, handler, required = false) {
  const entry = getEntry(zip, filename, required);
  if (!entry) return 0;

  let count = 0;
  const parser = Readable.from([entry.getData()]).pipe(csv());
  for await (const rawRow of parser) {
    await handler(cleanRow(rawRow));
    count += 1;
  }
  return count;
}

function requiredText(row, key, fileName, lineNumber) {
  const value = row[key];
  if (value === undefined || value === null || value === '') {
    throw new Error(`${fileName} row ${lineNumber}: missing ${key}`);
  }
  return value;
}

async function insertBatches(zip, fileName, Model, feedKey, feedVersion, mapRow, required) {
  let batch = [];
  let count = 0;

  const flush = async () => {
    if (!batch.length) return;
    await Model.insertMany(batch, { ordered: true });
    count += batch.length;
    batch = [];
  };

  await forEachCsv(zip, fileName, async (row) => {
    const mapped = mapRow(row, count + batch.length + 2);
    if (!mapped) return;
    batch.push({ feedKey, feedVersion, ...mapped });
    if (batch.length >= BATCH_SIZE) await flush();
  }, required);

  await flush();
  return count;
}

async function cleanupVersion(feedKey, feedVersion) {
  const filter = { feedKey, feedVersion };
  await Promise.all([
    GtfsAgency.deleteMany(filter),
    GtfsStop.deleteMany(filter),
    GtfsRoute.deleteMany(filter),
    GtfsTrip.deleteMany(filter),
    GtfsStopTime.deleteMany(filter),
    GtfsCalendar.deleteMany(filter),
    GtfsCalendarDate.deleteMany(filter),
    GtfsShapePoint.deleteMany(filter),
    GtfsTransfer.deleteMany(filter),
    GtfsFeed.deleteOne(filter)
  ]);
}

function normalizeAgency(rows) {
  if (!rows.length) throw new Error('agency.txt must contain at least one agency.');
  if (rows.length > 1 && rows.some((row) => !row.agency_id)) {
    throw new Error('agency_id is required when agency.txt contains multiple agencies.');
  }
  return rows.map((row, index) => ({
    agencyId: row.agency_id || '__default__',
    agencyName: requiredText(row, 'agency_name', 'agency.txt', index + 2),
    agencyUrl: row.agency_url || undefined,
    agencyTimezone: row.agency_timezone || 'Asia/Kolkata',
    agencyLang: row.agency_lang || undefined,
    agencyPhone: row.agency_phone || undefined
  }));
}

async function importGtfs({ zipPath, feedKey, providerName, version, importedBy = 'cli' }) {
  if (!fs.existsSync(zipPath)) throw new Error(`GTFS ZIP not found: ${zipPath}`);
  if (!/^[a-z0-9_-]+$/.test(feedKey)) throw new Error('feedKey must contain only lowercase letters, numbers, underscores, or hyphens.');
  if (!providerName) throw new Error('providerName is required.');

  const zipBuffer = fs.readFileSync(zipPath);
  const zip = new AdmZip(zipBuffer);
  const feedVersion = version || crypto.createHash('sha256').update(zipBuffer).digest('hex').slice(0, 16);
  const existing = await GtfsFeed.findOne({ feedKey, feedVersion });

  if (existing) {
    throw new Error(`Feed ${feedKey}@${feedVersion} already exists with status '${existing.status}'. Import a new version instead of replacing previously validated feed data.`);
  }

  const agenciesRaw = await readCsv(zip, 'agency.txt', true);
  const stopsRaw = await readCsv(zip, 'stops.txt', true);
  const routesRaw = await readCsv(zip, 'routes.txt', true);
  const tripsRaw = await readCsv(zip, 'trips.txt', true);
  const feedInfo = await readCsv(zip, 'feed_info.txt');
  const calendarsRaw = await readCsv(zip, 'calendar.txt');
  const calendarDatesRaw = await readCsv(zip, 'calendar_dates.txt');

  if (!stopsRaw.length || !routesRaw.length || !tripsRaw.length) {
    throw new Error('GTFS must contain stops, routes, and trips.');
  }
  if (!calendarsRaw.length && !calendarDatesRaw.length) {
    throw new Error('GTFS must contain calendar.txt or calendar_dates.txt.');
  }

  const agencyRows = normalizeAgency(agenciesRaw);
  const fallbackAgencyId = agencyRows[0].agencyId;
  const stopIds = new Set(stopsRaw.map((row) => row.stop_id).filter(Boolean));
  const routeIds = new Set(routesRaw.map((row) => row.route_id).filter(Boolean));
  const tripIds = new Set(tripsRaw.map((row) => row.trip_id).filter(Boolean));

  if (stopIds.size !== stopsRaw.length) throw new Error('stops.txt contains missing or duplicate stop_id values.');
  if (routeIds.size !== routesRaw.length) throw new Error('routes.txt contains missing or duplicate route_id values.');
  if (tripIds.size !== tripsRaw.length) throw new Error('trips.txt contains missing or duplicate trip_id values.');

  let invalidStopTimes = 0;
  const stopTimeEntry = getEntry(zip, 'stop_times.txt', true);
  const stopTimeParser = Readable.from([stopTimeEntry.getData()]).pipe(csv());
  for await (const raw of stopTimeParser) {
    const row = cleanRow(raw);
    if (!tripIds.has(row.trip_id) || !stopIds.has(row.stop_id)) invalidStopTimes += 1;
  }
  if (invalidStopTimes > 0) {
    throw new Error(`stop_times.txt contains ${invalidStopTimes} rows that reference an unknown trip_id or stop_id.`);
  }

  const serviceIds = new Set([
    ...calendarsRaw.map((row) => row.service_id),
    ...calendarDatesRaw.map((row) => row.service_id)
  ].filter(Boolean));
  const tripsWithService = tripsRaw.filter((row) => row.service_id && serviceIds.has(row.service_id));
  if (!tripsWithService.length) throw new Error('No trips reference a service_id present in calendar.txt or calendar_dates.txt.');

  const importLog = await FeedImportLog.create({
    feedKey,
    feedVersion,
    action: 'import',
    status: 'in_progress',
    importedBy,
    details: { fileName: path.basename(zipPath), fileSize: zipBuffer.length }
  });

  const startTime = Date.now();
  let cleanupNeeded = false;

  try {
    cleanupNeeded = true;

    await GtfsAgency.insertMany(agencyRows.map((item) => ({ feedKey, feedVersion, ...item })));

    const counts = {};
    counts.stops = await insertBatches(zip, 'stops.txt', GtfsStop, feedKey, feedVersion, (row, line) => ({
      stopId: requiredText(row, 'stop_id', 'stops.txt', line),
      stopCode: row.stop_code || undefined,
      stopName: requiredText(row, 'stop_name', 'stops.txt', line),
      stopDesc: row.stop_desc || undefined,
      stopLat: numberOr(requiredText(row, 'stop_lat', 'stops.txt', line)),
      stopLon: numberOr(requiredText(row, 'stop_lon', 'stops.txt', line)),
      zoneId: row.zone_id || undefined,
      locationType: numberOr(row.location_type, 0),
      parentStation: row.parent_station || undefined,
      wheelchairBoarding: numberOr(row.wheelchair_boarding, 0)
    }), true);

    counts.routes = await insertBatches(zip, 'routes.txt', GtfsRoute, feedKey, feedVersion, (row, line) => ({
      routeId: requiredText(row, 'route_id', 'routes.txt', line),
      agencyId: row.agency_id || fallbackAgencyId,
      routeShortName: row.route_short_name || row.route_long_name || row.route_id,
      routeLongName: row.route_long_name || row.route_short_name || row.route_id,
      routeType: numberOr(requiredText(row, 'route_type', 'routes.txt', line)),
      routeColor: row.route_color || undefined,
      routeTextColor: row.route_text_color || undefined
    }), true);

    counts.trips = await insertBatches(zip, 'trips.txt', GtfsTrip, feedKey, feedVersion, (row, line) => ({
      routeId: requiredText(row, 'route_id', 'trips.txt', line),
      serviceId: requiredText(row, 'service_id', 'trips.txt', line),
      tripId: requiredText(row, 'trip_id', 'trips.txt', line),
      tripHeadsign: row.trip_headsign || undefined,
      directionId: numberOr(row.direction_id, 0),
      blockId: row.block_id || undefined,
      shapeId: row.shape_id || undefined
    }), true);

    counts.stopTimes = await insertBatches(zip, 'stop_times.txt', GtfsStopTime, feedKey, feedVersion, (row, line) => ({
      tripId: requiredText(row, 'trip_id', 'stop_times.txt', line),
      arrivalTime: requiredText(row, 'arrival_time', 'stop_times.txt', line),
      departureTime: requiredText(row, 'departure_time', 'stop_times.txt', line),
      stopId: requiredText(row, 'stop_id', 'stop_times.txt', line),
      stopSequence: numberOr(requiredText(row, 'stop_sequence', 'stop_times.txt', line)),
      pickupType: numberOr(row.pickup_type, 0),
      dropOffType: numberOr(row.drop_off_type, 0)
    }), true);

    counts.calendars = await insertBatches(zip, 'calendar.txt', GtfsCalendar, feedKey, feedVersion, (row, line) => ({
      serviceId: requiredText(row, 'service_id', 'calendar.txt', line),
      monday: numberOr(row.monday, 0),
      tuesday: numberOr(row.tuesday, 0),
      wednesday: numberOr(row.wednesday, 0),
      thursday: numberOr(row.thursday, 0),
      friday: numberOr(row.friday, 0),
      saturday: numberOr(row.saturday, 0),
      sunday: numberOr(row.sunday, 0),
      startDate: requiredText(row, 'start_date', 'calendar.txt', line),
      endDate: requiredText(row, 'end_date', 'calendar.txt', line)
    }), false);

    counts.calendarDates = await insertBatches(zip, 'calendar_dates.txt', GtfsCalendarDate, feedKey, feedVersion, (row, line) => ({
      serviceId: requiredText(row, 'service_id', 'calendar_dates.txt', line),
      date: requiredText(row, 'date', 'calendar_dates.txt', line),
      exceptionType: numberOr(requiredText(row, 'exception_type', 'calendar_dates.txt', line))
    }), false);

    counts.shapes = await insertBatches(zip, 'shapes.txt', GtfsShapePoint, feedKey, feedVersion, (row, line) => ({
      shapeId: requiredText(row, 'shape_id', 'shapes.txt', line),
      shapePtLat: numberOr(requiredText(row, 'shape_pt_lat', 'shapes.txt', line)),
      shapePtLon: numberOr(requiredText(row, 'shape_pt_lon', 'shapes.txt', line)),
      shapePtSequence: numberOr(requiredText(row, 'shape_pt_sequence', 'shapes.txt', line)),
      shapeDistTraveled: numberOr(row.shape_dist_traveled)
    }), false);

    counts.transfers = await insertBatches(zip, 'transfers.txt', GtfsTransfer, feedKey, feedVersion, (row, line) => ({
      fromStopId: requiredText(row, 'from_stop_id', 'transfers.txt', line),
      toStopId: requiredText(row, 'to_stop_id', 'transfers.txt', line),
      transferType: numberOr(row.transfer_type, 0),
      minTransferTime: numberOr(row.min_transfer_time, 180),
      isCrossFeed: false
    }), false);

    const info = feedInfo[0] || {};
    const calendarStartDates = calendarsRaw.map((row) => row.start_date).filter(Boolean).sort();
    const calendarEndDates = calendarsRaw.map((row) => row.end_date).filter(Boolean).sort();

    const record = await GtfsFeed.create({
      feedKey,
      providerName,
      feedVersion,
      feedStartDate: info.feed_start_date || calendarStartDates[0],
      feedEndDate: info.feed_end_date || calendarEndDates.at(-1),
      feedPublisherName: info.feed_publisher_name || providerName,
      feedLang: info.feed_lang || 'en',
      status: 'validated',
      isActive: false,
      fileSize: zipBuffer.length,
      recordCounts: {
        stops: counts.stops,
        routes: counts.routes,
        trips: counts.trips,
        stopTimes: counts.stopTimes,
        shapes: counts.shapes,
        transfers: counts.transfers
      }
    });

    const details = {
      fileName: path.basename(zipPath),
      counts,
      invalidStopTimes,
      status: record.status,
      activationRequired: true
    };

    await FeedImportLog.updateOne(
      { _id: importLog._id },
      { $set: { status: 'completed', details, durationMs: Date.now() - startTime } }
    );

    console.log(JSON.stringify({ feedKey, feedVersion, record: record.recordCounts, counts, status: record.status, activated: false }, null, 2));
  } catch (error) {
    if (cleanupNeeded) await cleanupVersion(feedKey, feedVersion).catch(() => {});
    await FeedImportLog.updateOne(
      { _id: importLog._id },
      { $set: { status: 'failed', errorMessages: [error.message], durationMs: Date.now() - startTime } }
    ).catch(() => {});
    throw error;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const zipPath = args.zip ? path.resolve(args.zip) : '';
  await mongoose.connect(config.mongoUri);
  console.log('[GTFS Import] Connected to MongoDB.');

  try {
    await importGtfs({
      zipPath,
      feedKey: args['feed-key'],
      providerName: args['provider-name'],
      version: args.version,
      importedBy: args['imported-by'] || 'cli'
    });
  } finally {
    await mongoose.disconnect();
  }
}

import { fileURLToPath } from 'node:url';

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('[GTFS Import Error]', error.message);
    process.exitCode = 1;
  });
}
