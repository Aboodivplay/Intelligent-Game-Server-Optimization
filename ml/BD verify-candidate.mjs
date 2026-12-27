// Replay the trainer locally without contacting the dashboard or changing the active model.
import {execFileSync} from 'node:child_process'; // # Launch the repository's trainer with the same Node runtime.
import {readFileSync} from 'node:fs'; // # Read the candidate from disk without modifying it.
import {createHash} from 'node:crypto'; // # Use the same SHA-256 digest as the API.
import {fileURLToPath} from 'node:url'; // # Resolve the trainer on Windows as well as Linux.
import {modelValid} from '../supabase/functions/igso-api/BD slowdown.js'; // # Reuse the serving model's quality checks.
const [path,...files]=process.argv.slice(2); // # Separate the submitted report from the ordered exports.
if(!path || !files.length) throw Error('Usage: node "ml/BD verify-candidate.mjs" candidate.json export.json [...]'); // # Refuse incomplete reviews.
const candidate=JSON.parse(readFileSync(path,'utf8')); // # Parse the submitted model including its metrics.
const trainer=fileURLToPath(new URL('./BD%20slowdown.mjs',import.meta.url)); // # Locate the trusted trainer beside this tool.
const replay=JSON.parse(execFileSync(process.execPath,[trainer,...files],{maxBuffer:16777216})); // # Retrain and evaluate from the original data.
const payload=JSON.stringify(candidate); // # Normalize whitespace but preserve the field order used for versioning.
if(payload!==JSON.stringify(replay)) throw Error('Replay mismatch: check input order, model and metrics'); // # Reject edited results or changed inputs.
if(!modelValid(candidate) || candidate.threshold!==0.8) throw Error('Model quality gate failed'); // # Require the configured evaluation floor.
const version='logistic-'+createHash('sha256').update(payload).digest('hex'); // # Calculate the version the API would assign.
console.log(JSON.stringify({version,dataset:candidate.dataset,serverId:candidate.serverId,validation:candidate.validation,test:candidate.test},null,2)); // # Show the evidence for manual owner review.
// ◆ Feature | Reproduce a candidate from the original exports before promoting it.
