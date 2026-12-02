/**
 * Generate the iOS rideKey mapping from the Website registry.
 *
 * The Website owns rideKey, as it owns venueKey. The Swift file is generated
 * from lib/rideRatingKeys.ts and committed to the iOS repo as generated
 * output, so the two never drift. Both platforms join on the iOS stableID,
 * "{Park}|{land}|{name}", with no name matching anywhere.
 *
 * Usage:
 *   npm run ride:keys:swift -- --output <iOS>/Parkio/Models/RideRatingKeys.swift \
 *                              --sidecar <iOS>/Tools/RideKeys/RideRatingKeys.json
 */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { RIDE_KEY_PATTERN, RIDE_RATING_KEYS } from "../lib/rideRatingKeys";

function argument(name: string): string | undefined {
  const argv = process.argv;
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
}

const output = argument("--output");
const sidecar = argument("--sidecar");
if (!output || !sidecar) {
  console.error(
    "usage: exportRideKeysSwift --output <path/RideRatingKeys.swift> --sidecar <path/RideRatingKeys.json>",
  );
  process.exit(2);
}

const entries = Object.entries(RIDE_RATING_KEYS).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

// Fail closed before writing anything.
const problems: string[] = [];
const seenKeys = new Set<string>();
for (const [stableId, rideKey] of entries) {
  if (!RIDE_KEY_PATTERN.test(rideKey)) problems.push(`malformed rideKey '${rideKey}'`);
  if (seenKeys.has(rideKey)) problems.push(`duplicate rideKey '${rideKey}'`);
  seenKeys.add(rideKey);
  if (stableId.split("|").length !== 3) problems.push(`stableID is not Park|land|name: '${stableId}'`);
  if (stableId.includes('"') || stableId.includes("\\")) problems.push(`unescapable stableID: '${stableId}'`);
}
if (problems.length > 0) {
  console.error("rideKey registry is invalid:\n  " + problems.join("\n  "));
  process.exit(1);
}

const sourcePath = resolve(__dirname, "../lib/rideRatingKeys.ts");
const sourceSha = createHash("sha256").update(readFileSync(sourcePath)).digest("hex");

const rows = entries.map(([stableId, rideKey]) => `        "${stableId}": "${rideKey}",`).join("\n");

const swift = `// RideRatingKeys.swift — GENERATED. Do not edit by hand.
//
// Source of truth: Parkio-Website-Live/lib/rideRatingKeys.ts
// Regenerate with:
//   npm run ride:keys:swift -- --output <iOS>/Parkio/Models/RideRatingKeys.swift \\
//                              --sidecar <iOS>/Tools/RideKeys/RideRatingKeys.json
//
// sourceSha256: ${sourceSha}
// entries: ${entries.length}
//
// rideKey is the Website-owned immutable identity a shared ride rating is
// filed against. It is NOT a slug, NOT a stableID and NOT a display name, and
// it is never derived from a name at runtime: an unmapped attraction is simply
// not rateable rather than guessed at.

import Foundation

enum RideRatingKeys {

    /// stableID → rideKey, for every attraction the ratings backend accepts.
    static let byStableID: [String: String] = [
${rows}
    ]

    /// Guards against a silent partial regeneration.
    static let expectedCount = ${entries.length}

    /// The rideKey for an attraction, or nil when it is not rateable yet.
    static func rideKey(forStableID stableID: String) -> String? {
        byStableID[stableID]
    }

    static func isRateable(stableID: String) -> Bool {
        byStableID[stableID] != nil
    }
}
`;

writeFileSync(output, swift, "utf8");
writeFileSync(
  sidecar,
  JSON.stringify({ sourceSha256: sourceSha, count: entries.length, byStableID: Object.fromEntries(entries) }, null, 2) + "\n",
  "utf8",
);

console.log(`wrote ${output}`);
console.log(`wrote ${sidecar}`);
console.log(`  entries      : ${entries.length}`);
console.log(`  sourceSha256 : ${sourceSha}`);
