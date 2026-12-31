"use client";

import { useRef, useState } from "react";
import { InvoiceReview } from "@/components/InvoiceReview";
import type { CheckResult, ExtractedInvoice } from "@/lib/types";

const ACCEPTED_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function Home() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extracted, setExtracted] = useState<ExtractedInvoice | null>(null);
  const [checkResult, setCheckResult] = useState<CheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleSelectedFile(candidate: File | undefined) {
    setError(null);
    if (!candidate) return;

    if (!ACCEPTED_TYPES.includes(candidate.type)) {
      setError("Please upload a PDF, PNG, JPG, or WebP invoice.");
      return;
    }

    if (candidate.size > MAX_FILE_SIZE_BYTES) {
      setError("File is too large. Please upload a file under 10 MB.");
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setFile(candidate);
    setPreviewUrl(URL.createObjectURL(candidate));
    setExtracted(null);
    setCheckResult(null);
  }

  function handleInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    handleSelectedFile(event.target.files?.[0]);
    event.target.value = "";
  }

  function handleDragOver(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    handleSelectedFile(event.dataTransfer.files?.[0]);
  }

  function clearFile() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setFile(null);
    setPreviewUrl(null);
    setExtracted(null);
    setCheckResult(null);
    setError(null);
  }

  async function handleExtract() {
    if (!file) return;

    setError(null);
    setExtracted(null);
    setCheckResult(null);
    setIsExtracting(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/extract", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        invoice?: ExtractedInvoice;
        check?: CheckResult;
        error?: string;
      };

      if (!response.ok || !data.invoice || !data.check) {
        setError(data.error ?? "Extraction failed. Please try again.");
        return;
      }

      setExtracted(data.invoice);
      setCheckResult(data.check);
    } catch {
      setError("Network error while extracting the invoice. Please try again.");
    } finally {
      setIsExtracting(false);
    }
  }

  const isPdf = file?.type === "application/pdf";
  const isReviewing = Boolean(file && previewUrl && extracted && checkResult);

  return (
    <main
      className={`mx-auto flex min-h-screen flex-col px-6 py-10 ${
        isReviewing ? "max-w-7xl" : "max-w-3xl"
      }`}
    >
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Invoice Checker
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Upload a PDF or image invoice to extract fields, run rule checks, and
          approve it safely.
        </p>
      </header>

      <input
        ref={inputRef}
        type="file"
        accept=".pdf,image/png,image/jpeg,image/webp"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Upload invoice file"
      />

      {isReviewing && file && previewUrl && extracted && checkResult ? (
        <InvoiceReview
          fileName={file.name}
          isPdf={isPdf}
          previewUrl={previewUrl}
          initialInvoice={extracted}
          initialCheck={checkResult}
          onStartOver={clearFile}
        />
      ) : !file ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-16 text-center transition-colors ${
            isDragging
              ? "border-blue-600 bg-blue-50"
              : "border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50"
          }`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            className="mb-4 h-10 w-10 text-slate-400"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
            />
          </svg>
          <p className="text-base font-medium text-slate-900">
            Drop an invoice here, or click to browse
          </p>
          <p className="mt-1.5 text-sm text-slate-500">
            Supports PDF, PNG, JPG, and WebP up to 10 MB
          </p>
        </div>
      ) : (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">
                {file.name}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {isPdf ? "PDF document" : "Image"} · {formatFileSize(file.size)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={isExtracting}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={clearFile}
                disabled={isExtracting}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Remove
              </button>
            </div>
          </div>

          <div className="bg-slate-100 p-4">
            {previewUrl && isPdf ? (
              <iframe
                src={previewUrl}
                title={`Preview of ${file.name}`}
                className="h-[520px] w-full rounded-lg border border-slate-200 bg-white"
              />
            ) : previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local blob preview URL
              <img
                src={previewUrl}
                alt={`Preview of ${file.name}`}
                className="mx-auto max-h-[520px] rounded-lg border border-slate-200 bg-white object-contain"
              />
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
            <p className="text-xs text-slate-500">
              {isExtracting
                ? "Reading invoice on the server with Gemini..."
                : "Your file is sent to the server only — the API key stays private."}
            </p>
            <button
              type="button"
              onClick={handleExtract}
              disabled={isExtracting}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-blue-400"
            >
              {isExtracting ? "Extracting..." : "Extract fields"}
            </button>
          </div>
        </section>
      )}

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}
    </main>
  );
}
