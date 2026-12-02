/// <reference lib="webworker" />
// Runs the cover chain for large imports (see coverAnalysisWorkerCore.ts).
import { computeBarXLayoutSeed } from "./compressedComplexScene";
import { createCoverAnalysisHandler } from "./coverAnalysisWorkerCore";
import type { CoverAnalysisWorkerRequest } from "./coverAnalysisWorkerTypes";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const handle = createCoverAnalysisHandler();

scope.onmessage = (event: MessageEvent<CoverAnalysisWorkerRequest>) => {
  const response = handle(event.data);
  scope.postMessage(response);
  // After the analysis is on its way, prepare the bar X layouts that would
  // otherwise be computed on the main thread the first time they are shown.
  if (response.type === "cover-analyzed" && response.analysis.cover) {
    try {
      scope.postMessage({
        type: "layouts",
        requestId: response.requestId,
        seed: computeBarXLayoutSeed(response.analysis.cover.barX),
      });
    } catch {
      // The page computes the layouts itself if this fails.
    }
  }
};
