// Prints the first of the phone's rows of a plugin whose key or value holds a text, as `<key> <value as JSON>`, or
// nothing; the rows come on stdin as list_device_status answers them.
//
// Usage: node tests/phone/rows.mjs <plugin> <text>

const [plugin, text] = process.argv.slice(2);
let given = "";
for await (const chunk of process.stdin) given += chunk;
const rows = JSON.parse(given || "[]");
const found = rows.find((row) => row.plugin === plugin && `${row.key} ${JSON.stringify(row.value)}`.includes(text));
if (found) process.stdout.write(`${found.key} ${JSON.stringify(found.value)}\n`);
