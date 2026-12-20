type Vector3 = [number, number, number];

const WGS84_A = 6378137;
const WGS84_E2 = 6.69437999014e-3;

export function geodeticToEcef(lon: number, lat: number, altitude: number): Vector3 {
	const phi = lat * Math.PI / 180;
	const lambda = lon * Math.PI / 180;
	const sinLat = Math.sin(phi);
	const radius = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
	return [
		(radius + altitude) * Math.cos(phi) * Math.cos(lambda),
		(radius + altitude) * Math.cos(phi) * Math.sin(lambda),
		(radius * (1 - WGS84_E2) + altitude) * sinLat,
	];
}

// glTF axes after the exported STG rotation (heading 270, pitch 0, roll 90).
export function getWestUpNorthFrame(lon: number, lat: number): [Vector3, Vector3, Vector3] {
	const phi = lat * Math.PI / 180;
	const lambda = lon * Math.PI / 180;
	return [
		[Math.sin(lambda), -Math.cos(lambda), 0],
		[Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)],
		[-Math.sin(phi) * Math.cos(lambda), -Math.sin(phi) * Math.sin(lambda), Math.cos(phi)],
	];
}
