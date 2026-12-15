import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const runtime = "nodejs";

// Never resolve a request path on disk. Only these pinned package assets are public.
const files = new Map([
  ["worker.min.js", "tesseract.js/dist/worker.min.js"],
  ["tesseract-core-lstm.wasm.js", "tesseract.js-core/tesseract-core-lstm.wasm.js"],
  ["tesseract-core-simd-lstm.wasm.js", "tesseract.js-core/tesseract-core-simd-lstm.wasm.js"],
  ["chi_sim.traineddata.gz", "@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz"],
  ["eng.traineddata.gz", "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"],
]);

export async function GET(_request: Request, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  const file = files.get(asset);
  if (!file) return new Response(null, { status: 404 });
  const data = await readFile(join(process.cwd(), "node_modules", file));
  return new Response(data, {
    headers: {
      "Content-Type": asset.endsWith(".js") ? "text/javascript; charset=utf-8" : "application/gzip",
      "Cache-Control": "public, max-age=86400",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
