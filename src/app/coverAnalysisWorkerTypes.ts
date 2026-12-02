import type { VirtualAlgebraicFiberingCertificate } from "../fibering/certificate";
import type { QuotientComplex } from "../quotient";
import type { BarXLayoutSeed } from "./compressedComplexScene";
import type {
  CoorientationAnalysis,
  CoverAnalysis,
  WallSigns,
} from "./coverAnalysis";

/**
 * What the UI shows of a fibering certificate. The full certificate for C44
 * is about 8.7 MB (mostly the primitive Schreier homomorphism), and sending
 * it on every wall flip cost the main thread tens of milliseconds to
 * deserialise; the worker keeps it and sends it only for an export.
 */
export type FiberingCertificateSummary = Pick<
  VirtualAlgebraicFiberingCertificate,
  | "schemaVersion"
  | "kind"
  | "method"
  | "status"
  | "source"
  | "result"
  | "errors"
  | "warnings"
  | "references"
>;

export function summarizeFiberingCertificate(
  certificate: VirtualAlgebraicFiberingCertificate,
): FiberingCertificateSummary {
  const { schemaVersion, kind, method, status, source, result } = certificate;
  return {
    schemaVersion,
    kind,
    method,
    status,
    source,
    result,
    errors: certificate.errors,
    warnings: certificate.warnings,
    references: certificate.references,
  };
}

export type CoverAnalysisWorkerRequest =
  | { type: "analyze-cover"; requestId: number; quotient: QuotientComplex }
  | {
      type: "evaluate-coorientation";
      requestId: number;
      /** requestId of the analyze-cover call this evaluation refers to. */
      coverRequestId: number;
      wallSigns: WallSigns;
    }
  | {
      /** The full certificate for the last evaluated coorientation. */
      type: "get-certificate";
      requestId: number;
      coverRequestId: number;
    };

export type CoverAnalysisWorkerResponse =
  | {
      type: "cover-analyzed";
      requestId: number;
      analysis: CoverAnalysis;
      elapsedMs: number;
    }
  | {
      type: "coorientation-evaluated";
      requestId: number;
      result: CoorientationAnalysis;
      certificate?: FiberingCertificateSummary;
      elapsedMs: number;
    }
  | {
      type: "certificate";
      requestId: number;
      certificate?: VirtualAlgebraicFiberingCertificate;
    }
  | {
      /** Sent after "cover-analyzed" for the same request: bar X layouts. */
      type: "layouts";
      requestId: number;
      seed: BarXLayoutSeed;
    }
  | { type: "cover-analysis-failed"; requestId: number; message: string };
