import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { config } from './config.js';
import { geodeticToEcef } from './geodesy.js';
import { getAltitudeWS2, getFilePathFromTileIndex, getTileIndexFromCoord } from './terrain.js';

function terrainMesh(lat: number, lon: number, altitude: number): Buffer {
	const center = geodeticToEcef(lon, lat, altitude);
	const vertices = [
		geodeticToEcef(lon - 0.002, lat - 0.002, altitude),
		geodeticToEcef(lon + 0.002, lat - 0.002, altitude),
		geodeticToEcef(lon, lat + 0.002, altitude),
	];
	const header = Buffer.alloc(12);
	header.writeUInt16LE(10, 0);
	header.writeUInt16LE(0x5347, 2);
	header.writeUInt32LE(3, 8);

	const object = (type: number, elements: Buffer[], properties: Buffer[] = []): Buffer => {
		const objectHeader = Buffer.alloc(9);
		objectHeader.writeUInt8(type, 0);
		objectHeader.writeUInt32LE(properties.length, 1);
		objectHeader.writeUInt32LE(elements.length, 5);
		const elementBuffers = elements.flatMap((element) => {
			const size = Buffer.alloc(4);
			size.writeUInt32LE(element.length);
			return [size, element];
		});
		return Buffer.concat([objectHeader, ...properties, ...elementBuffers]);
	};

	const boundingSphere = Buffer.alloc(28);
	center.forEach((value, index) => boundingSphere.writeDoubleLE(value, index * 8));
	const offsets = Buffer.alloc(vertices.length * 12);
	vertices.forEach((vertex, index) => vertex.forEach((value, axis) => {
		offsets.writeFloatLE(value - center[axis], index * 12 + axis * 4);
	}));
	const indexTypes = Buffer.alloc(6);
	indexTypes.writeUInt8(1, 0);
	indexTypes.writeUInt32LE(1, 1);
	indexTypes.writeUInt8(1, 5);
	const indices = Buffer.alloc(12);
	indices.writeUInt32LE(1, 4);
	indices.writeUInt32LE(2, 8);
	return Buffer.concat([
		header,
		object(0, [boundingSphere]),
		object(1, [offsets]),
		object(10, [indices], [indexTypes]),
	]);
}

function writeTile(root: string, version: 2 | 3, lat: number, lon: number, entries: Array<{ name: string; type: string; mesh: Buffer }>): void {
	const index = getTileIndexFromCoord(lat, lon);
	const directory = path.join(root, `Terrain_WS${version}`, getFilePathFromTileIndex(index));
	fs.mkdirSync(directory, { recursive: true });
	fs.writeFileSync(path.join(directory, `${index}.stg`), entries.map(({ type, name }) => `${type} ${name}`).join('\n'));
	for (const { name, mesh } of entries) {
		fs.writeFileSync(path.join(directory, name), mesh);
	}
}

async function withTerrainFixtures(run: (root: string) => Promise<void>): Promise<void> {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scone-terrain-test-'));
	const original = {
		tempDir: config.tempDir,
		sceneryDirectories: config.sceneryDirectories,
		deadTilesWS2: config.deadTilesWS2,
		deadTilesTerrWS3: config.deadTilesTerrWS3,
		deadTilesVpbWS3: config.deadTilesVpbWS3,
		fetch: globalThis.fetch,
	};
	config.tempDir = root;
	config.sceneryDirectories = [];
	config.deadTilesWS2 = [];
	config.deadTilesTerrWS3 = [];
	config.deadTilesVpbWS3 = [];
	globalThis.fetch = async () => new Response(null, { status: 404 });
	try {
		await run(root);
	} finally {
		Object.assign(config, {
			tempDir: original.tempDir,
			sceneryDirectories: original.sceneryDirectories,
			deadTilesWS2: original.deadTilesWS2,
			deadTilesTerrWS3: original.deadTilesTerrWS3,
			deadTilesVpbWS3: original.deadTilesVpbWS3,
		});
		globalThis.fetch = original.fetch;
		fs.rmSync(root, { recursive: true, force: true });
	}
}

test('samples an overlapping airport in a neighboring tile for WS2 and WS3', async () => {
	await withTerrainFixtures(async (root) => {
		const lat = 61.172675639390945;
		const lon = -150.00114172697067;
		for (const version of [2, 3] as const) {
			writeTile(root, version, lat, lon, [
				{ type: 'OBJECT_BASE', name: 'base.btg', mesh: terrainMesh(lat, lon, 10) },
			]);
			writeTile(root, version, lat, -149.999, [
				{ type: 'OBJECT_BASE', name: 'other-base.btg', mesh: terrainMesh(lat, lon, 100) },
				{ type: 'OBJECT', name: 'airport.btg', mesh: terrainMesh(lat, lon, 30) },
			]);
			const altitude = await getAltitudeWS2(lat, lon, version);
			assert.ok(altitude !== null && Math.abs(altitude - 30) < 0.1, `WS${version}: ${altitude}`);
		}
	});
});

test('finds an airport across the antimeridian when the containing tile is absent', async () => {
	await withTerrainFixtures(async (root) => {
		const lat = 1.05;
		const lon = 179.999;
		for (const version of [2, 3] as const) {
			writeTile(root, version, lat, -179.999, [
				{ type: 'OBJECT', name: 'airport.btg', mesh: terrainMesh(lat, lon, 40) },
			]);
			const altitude = await getAltitudeWS2(lat, lon, version);
			assert.ok(altitude !== null && Math.abs(altitude - 40) < 0.1, `WS${version}: ${altitude}`);
		}
	});
});

test('does not use a neighboring base mesh as an airport', async () => {
	await withTerrainFixtures(async (root) => {
		const lat = 61.172675639390945;
		const lon = -150.00114172697067;
		writeTile(root, 2, lat, -149.999, [
			{ type: 'OBJECT_BASE', name: 'base.btg', mesh: terrainMesh(lat, lon, 100) },
		]);
		await assert.rejects(getAltitudeWS2(lat, lon, 2), /Unable to sample WS2 terrain elevation/);
	});
});

test('downloads a neighboring airport without downloading its base terrain', async () => {
	await withTerrainFixtures(async () => {
		const lat = 61.172675639390945;
		const lon = -150.00114172697067;
		const airport = zlib.gzipSync(terrainMesh(lat, lon, 30));
		const requests: string[] = [];
		globalThis.fetch = async (input) => {
			const url = String(input);
			requests.push(url);
			if (url.endsWith('/501192.stg')) {
				return new Response('OBJECT_BASE base.btg\nOBJECT airport.btg\n');
			}
			if (url.endsWith('/airport.btg.gz')) {
				return new Response(new Uint8Array(airport));
			}
			return new Response(null, { status: 404 });
		};
		const altitude = await getAltitudeWS2(lat, lon, 2);
		assert.ok(altitude !== null && Math.abs(altitude - 30) < 0.1);
		assert.ok(requests.some((url) => url.endsWith('/airport.btg.gz')));
		assert.ok(!requests.some((url) => url.endsWith('/base.btg.gz')));
	});
});

test('retains the WS3 VPB fallback when no airport mesh intersects', async () => {
	await withTerrainFixtures(async (root) => {
		const lat = 61.172675639390945;
		const lon = -150.00114172697067;
		writeTile(root, 3, lat, lon, []);
		assert.equal(await getAltitudeWS2(lat, lon, 3), 0);
	});
});

test('tries later scenery and cached WS2 tiles when an earlier tile has no surface at the point', async () => {
	await withTerrainFixtures(async (root) => {
		const lat = 61.174274906516075;
		const lon = -149.95115652680397;
		const first = path.join(root, 'first');
		const second = path.join(root, 'second');
		config.sceneryDirectories = [first, second];
		writeTile(first, 2, lat, lon, [
			{ type: 'OBJECT', name: 'other-airport.btg', mesh: terrainMesh(lat + 0.02, lon, 20) },
		]);
		writeTile(second, 2, lat, lon, [
			{ type: 'OBJECT_BASE', name: 'base.btg', mesh: terrainMesh(lat, lon, 30) },
		]);
		writeTile(root, 2, lat, lon, [
			{ type: 'OBJECT_BASE', name: 'base.btg', mesh: terrainMesh(lat, lon, 40) },
		]);
		const secondAltitude = await getAltitudeWS2(lat, lon, 2);
		assert.ok(secondAltitude !== null && Math.abs(secondAltitude - 30) < 0.1);
		config.sceneryDirectories = [first];
		const cachedAltitude = await getAltitudeWS2(lat, lon, 2);
		assert.ok(cachedAltitude !== null && Math.abs(cachedAltitude - 40) < 0.1);
	});
});

test('downloads WS2 terrain when a local tile does not cover the point', async () => {
	await withTerrainFixtures(async (root) => {
		const lat = 61.174274906516075;
		const lon = -149.95115652680397;
		const local = path.join(root, 'local');
		config.sceneryDirectories = [local];
		writeTile(local, 2, lat, lon, [
			{ type: 'OBJECT', name: 'other-airport.btg', mesh: terrainMesh(lat + 0.02, lon, 20) },
		]);
		const base = zlib.gzipSync(terrainMesh(lat, lon, 35));
		globalThis.fetch = async (input) => {
			const url = String(input);
			if (url.endsWith('/501192.stg')) return new Response('OBJECT_BASE base.btg\n');
			if (url.endsWith('/base.btg.gz')) return new Response(new Uint8Array(base));
			return new Response(null, { status: 404 });
		};
		const altitude = await getAltitudeWS2(lat, lon, 2);
		assert.ok(altitude !== null && Math.abs(altitude - 35) < 0.1);
	});
});

test('preserves WS3 VPB fallback instead of sampling a lower-priority terrain tile', async () => {
	await withTerrainFixtures(async (root) => {
		const lat = 61.174274906516075;
		const lon = -149.95115652680397;
		const local = path.join(root, 'local');
		config.sceneryDirectories = [local];
		writeTile(local, 3, lat, lon, []);
		writeTile(root, 3, lat, lon, [
			{ type: 'OBJECT', name: 'airport.btg', mesh: terrainMesh(lat, lon, 35) },
		]);
		assert.equal(await getAltitudeWS2(lat, lon, 3), 0);
	});
});
