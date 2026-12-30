import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
  agentRules: false,
  output: "standalone",
  // pdf-parse loads pdf.worker.mjs at runtime; bundling it breaks that path in dev.
  serverExternalPackages: ["pdf-parse", "pdfjs-dist"],
  outputFileTracingIncludes: {
    "/api/ocr/*": [
      "./node_modules/tesseract.js/dist/worker.min.js",
      "./node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
      "./node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
      "./node_modules/@tesseract.js-data/*/4.0.0_best_int/*.traineddata.gz",
    ],
    "/api/resume/extract": [
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/@napi-rs/**/*",
    ],
    "/api/resume/export": [
      "./node_modules/@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-400-normal.woff",
    ],
  },
};

export default nextConfig;
