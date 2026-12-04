import { writeFile } from "node:fs/promises";
import { createApp } from "../src/app";

const response = await createApp(undefined, { mode: "development" }).request("/openapi.json");
if (!response.ok) throw new Error(`OpenAPI export failed with status ${response.status}`);

const document = await response.json();
await writeFile(new URL("../openapi.json", import.meta.url), `${JSON.stringify(document, null, 2)}\n`);
