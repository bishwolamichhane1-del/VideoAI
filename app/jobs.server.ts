// app/services/jobs.server.ts
// Lightweight in-process job store for video generation history.
// In production, swap the Map for a database (e.g. Prisma + SQLite/Postgres).

export type JobStatus = "generating" | "polling" | "completed" | "failed";

export interface VideoJob {
  id: string;                  // uuid
  shop: string;                // mystore.myshopify.com
  productId: string;
  productTitle: string;
  productHandle: string;
  imageUrl: string;            // anchor image used
  videoType: string;           // cinematic | product_showcase | lifestyle | macro
  duration: number;            // seconds
  promptMode: "auto" | "custom";
  customPrompt?: string;
  operationName?: string;      // Veo long-running op name
  videoUrl?: string;           // final download URL
  status: JobStatus;
  errorMessage?: string;
  addedToGallery: boolean;
  createdAt: string;           // ISO
  completedAt?: string;        // ISO
}

// ── Global in-memory store ────────────────────────────────────────────────────
// Survives across requests in the same Node process.
declare global {
  // eslint-disable-next-line no-var
  var __videoJobs: Map<string, VideoJob> | undefined;
}

if (!global.__videoJobs) {
  global.__videoJobs = new Map<string, VideoJob>();
}

const store = global.__videoJobs;

// ── CRUD helpers ──────────────────────────────────────────────────────────────

export function createJob(job: Omit<VideoJob, "id" | "createdAt">): VideoJob {
  const id = crypto.randomUUID();
  const record: VideoJob = { ...job, id, createdAt: new Date().toISOString() };
  store.set(id, record);
  return record;
}

export function getJob(id: string): VideoJob | undefined {
  return store.get(id);
}

export function updateJob(id: string, patch: Partial<VideoJob>): VideoJob | undefined {
  const job = store.get(id);
  if (!job) return undefined;
  const updated = { ...job, ...patch };
  store.set(id, updated);
  return updated;
}

export function getJobsByShop(shop: string): VideoJob[] {
  return [...store.values()]
    .filter((j) => j.shop === shop)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function deleteJob(id: string): boolean {
  return store.delete(id);
}

// ── Stats helper ──────────────────────────────────────────────────────────────

export interface JobStats {
  total: number;
  completed: number;
  inProgress: number;
  failed: number;
  addedToGallery: number;
}

export function getStatsByShop(shop: string): JobStats {
  const jobs = getJobsByShop(shop);
  return {
    total: jobs.length,
    completed: jobs.filter((j) => j.status === "completed").length,
    inProgress: jobs.filter((j) => j.status === "generating" || j.status === "polling").length,
    failed: jobs.filter((j) => j.status === "failed").length,
    addedToGallery: jobs.filter((j) => j.addedToGallery).length,
  };
}