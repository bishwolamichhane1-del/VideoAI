// app/routes/_app.library.tsx
import { useState, useEffect, useCallback } from "react";
import { data, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { useLoaderData, useFetcher, useRevalidator } from "react-router";
import { authenticate } from "../shopify.server";
import { aiService } from "../ai.server";
import {
  getJobsByShop,
  getStatsByShop,
  updateJob,
  deleteJob,
  type VideoJob,
  type JobStats,
} from "../jobs.server";
import {
  Page,
  Layout,
  Card,
  Banner,
  Text,
  BlockStack,
  InlineStack,
  InlineGrid,
  Divider,
  Badge,
  Button,
  Box,
  Spinner,
  Tooltip,
  EmptyState,
} from "@shopify/polaris";
import { RefreshIcon, DeleteIcon, ExternalIcon } from "@shopify/polaris-icons";

// ─── Loader ───────────────────────────────────────────────────────────────────

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const jobs = getJobsByShop(shop);
  const stats = getStatsByShop(shop);
  return data({ jobs, stats, shop });
};

// ─── Action ───────────────────────────────────────────────────────────────────

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent") as string;

  if (intent === "poll_job") {
    const jobId = formData.get("jobId") as string;
    const operationName = formData.get("operationName") as string;
    try {
      const result = await aiService.pollVideoOperation(operationName);
      if (result.status === "completed" && result.videoUrl) {
        updateJob(jobId, {
          status: "completed",
          videoUrl: result.videoUrl,
          completedAt: new Date().toISOString(),
        });
        return data({ intent, jobId, status: "completed", videoUrl: result.videoUrl });
      } else if (result.status === "failed") {
        updateJob(jobId, { status: "failed", errorMessage: result.error });
        return data({ intent, jobId, status: "failed", error: result.error });
      }
      return data({ intent, jobId, status: "pending" });
    } catch (e: any) {
      updateJob(jobId, { status: "failed", errorMessage: e.message });
      return data({ intent, jobId, status: "failed", error: e.message });
    }
  }

  if (intent === "add_to_gallery") {
    const jobId = formData.get("jobId") as string;
    const productId = formData.get("productId") as string;
    const videoUrl = formData.get("videoUrl") as string;
    const productTitle = formData.get("productTitle") as string;
    try {
      const result = await aiService.addVideoToProductGallery(
        admin.graphql, productId, videoUrl, productTitle
      );
      if (result.success) {
        updateJob(jobId, { addedToGallery: true });
        return data({ intent, jobId, success: true });
      }
      return data({ intent, jobId, success: false, error: result.error });
    } catch (e: any) {
      return data({ intent, jobId, success: false, error: e.message });
    }
  }

  if (intent === "delete_job") {
    const jobId = formData.get("jobId") as string;
    deleteJob(jobId);
    return data({ intent, jobId, deleted: true });
  }

  if (intent === "retry_job") {
    const jobId = formData.get("jobId") as string;
    updateJob(jobId, { status: "generating", errorMessage: undefined, videoUrl: undefined });
    return data({ intent, jobId });
  }

  return data({ error: "Unknown intent" });
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function duration(job: VideoJob): string | null {
  if (!job.completedAt) return null;
  const ms = new Date(job.completedAt).getTime() - new Date(job.createdAt).getTime();
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

const STATUS_META: Record<VideoJob["status"], { label: string; tone: "success" | "attention" | "critical" | "new" | "info" }> = {
  completed: { label: "Completed", tone: "success" },
  generating: { label: "Generating", tone: "attention" },
  polling: { label: "Rendering", tone: "attention" },
  failed: { label: "Failed", tone: "critical" },
};

const VIDEO_TYPE_LABELS: Record<string, string> = {
  cinematic: "Cinematic",
  product_showcase: "Product Showcase",
  lifestyle: "Lifestyle",
  macro: "Macro / Detail",
};

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: number | string;
  sub?: string;
  accent?: string;
}) {
  return (
    <div style={{
      background: "var(--p-color-bg-surface)",
      border: "1px solid var(--p-color-border)",
      borderRadius: "10px",
      padding: "18px 20px",
    }}>
      <BlockStack gap="100">
        <Text as="p" variant="bodySm" tone="subdued">{label}</Text>
        <Text as="p" variant="headingXl" fontWeight="bold">
          {accent ? (
            <span style={{ color: accent }}>{value}</span>
          ) : value}
        </Text>
        {sub && <Text as="p" variant="bodySm" tone="subdued">{sub}</Text>}
      </BlockStack>
    </div>
  );
}

// ─── Job Row ──────────────────────────────────────────────────────────────────

function JobRow({
  job,
  onPoll,
  onAddToGallery,
  onDelete,
  fetcher,
}: {
  job: VideoJob;
  onPoll: (job: VideoJob) => void;
  onAddToGallery: (job: VideoJob) => void;
  onDelete: (job: VideoJob) => void;
  fetcher: any;
}) {
  const isWorking = job.status === "generating" || job.status === "polling";
  const meta = STATUS_META[job.status];
  const [expanded, setExpanded] = useState(false);
  const [videoError, setVideoError] = useState(false);

  return (
    <div style={{
      background: "var(--p-color-bg-surface)",
      borderRadius: "10px",
      border: "1px solid var(--p-color-border)",
      overflow: "hidden",
      transition: "box-shadow 0.15s",
    }}>
      {/* Main row */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "56px 1fr auto",
        gap: "0",
        alignItems: "stretch",
      }}>
        {/* Thumbnail */}
        <div
          onClick={() => job.status === "completed" && setExpanded((v) => !v)}
          style={{
            background: "var(--p-color-bg-surface-secondary)",
            borderRight: "1px solid var(--p-color-border)",
            display: "flex", alignItems: "center", justifyContent: "center",
            cursor: job.status === "completed" ? "pointer" : "default",
            flexShrink: 0,
            minHeight: "64px",
          }}
        >
          {job.imageUrl ? (
            <img
              src={job.imageUrl}
              alt={job.productTitle}
              style={{ width: "56px", height: "64px", objectFit: "cover", display: "block" }}
            />
          ) : (
            <span style={{ fontSize: "20px", opacity: 0.3 }}>🖼️</span>
          )}
          {/* Overlay play hint on completed */}
          {job.status === "completed" && (
            <div style={{
              position: "absolute",
              width: "20px", height: "20px", borderRadius: "50%",
              background: "rgba(0,0,0,0.45)",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <span style={{ color: "#fff", fontSize: "9px", marginLeft: "1px" }}>▶</span>
            </div>
          )}
        </div>

        {/* Info */}
        <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
          <InlineStack gap="200" blockAlign="center" wrap={false}>
            <Text as="p" variant="bodyMd" fontWeight="semibold" truncate>
              {job.productTitle}
            </Text>
            <Badge tone={meta.tone}>{meta.label}</Badge>
            {job.addedToGallery && <Badge tone="success">In gallery</Badge>}
          </InlineStack>

          <InlineStack gap="300" wrap>
            {job.videoType && (
              <Text as="p" variant="bodySm" tone="subdued">
                {VIDEO_TYPE_LABELS[job.videoType] ?? job.videoType}
              </Text>
            )}
            <Text as="p" variant="bodySm" tone="subdued">·</Text>
            <Text as="p" variant="bodySm" tone="subdued">{job.duration}s</Text>
            <Text as="p" variant="bodySm" tone="subdued">·</Text>
            <Text as="p" variant="bodySm" tone="subdued">{job.promptMode === "custom" ? "Custom prompt" : "Auto prompt"}</Text>
            <Text as="p" variant="bodySm" tone="subdued">·</Text>
            <Text as="p" variant="bodySm" tone="subdued">{timeAgo(job.createdAt)}</Text>
            {duration(job) && (
              <>
                <Text as="p" variant="bodySm" tone="subdued">·</Text>
                <Text as="p" variant="bodySm" tone="subdued">took {duration(job)}</Text>
              </>
            )}
          </InlineStack>

          {job.status === "failed" && job.errorMessage && (
            <Text as="p" variant="bodySm" tone="critical" truncate>
              {job.errorMessage}
            </Text>
          )}

          {isWorking && (
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "2px" }}>
              <div style={{
                width: "120px", height: "3px", borderRadius: "99px",
                background: "var(--p-color-border)", overflow: "hidden",
              }}>
                <div style={{
                  height: "100%", width: "45%", borderRadius: "99px",
                  background: "linear-gradient(90deg, #6366f1, #34d399)",
                  animation: "shimmer 1.8s ease-in-out infinite",
                }} />
              </div>
              <Text as="p" variant="bodySm" tone="subdued">
                {job.status === "polling" ? "Rendering…" : "Generating prompt…"}
              </Text>
            </div>
          )}
        </div>

        {/* Actions */}
        <div style={{
          padding: "10px 12px",
          display: "flex", flexDirection: "column",
          alignItems: "flex-end", justifyContent: "center",
          gap: "6px",
          borderLeft: "1px solid var(--p-color-border)",
          background: "var(--p-color-bg-surface-secondary)",
          minWidth: "130px",
        }}>
          {job.status === "completed" && (
            <>
              <Button
                size="slim"
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? "Hide video" : "View video"}
              </Button>
              {!job.addedToGallery && (
                <Button
                  size="slim"
                  variant="primary"
                  onClick={() => onAddToGallery(job)}
                >
                  Add to store
                </Button>
              )}
              {job.videoUrl && (
                <a
                  href={job.videoUrl}
                  download={`${job.productHandle}-video.mp4`}
                  style={{ textDecoration: "none" }}
                >
                  <Button size="slim">Download</Button>
                </a>
              )}
            </>
          )}

          {isWorking && (
            <Button
              size="slim"
              icon={RefreshIcon}
              onClick={() => onPoll(job)}
            >
              Check status
            </Button>
          )}

          {job.status === "failed" && (
            <Button size="slim" variant="primary" url="/app/generate">
              Try again
            </Button>
          )}

          <Button
            size="slim"
            tone="critical"
            icon={DeleteIcon}
            onClick={() => onDelete(job)}
          >
            Delete
          </Button>
        </div>
      </div>

      {/* Expanded video player */}
      {expanded && job.videoUrl && (
        <div style={{ borderTop: "1px solid var(--p-color-border)" }}>
          {videoError ? (
            <div style={{
              padding: "20px", textAlign: "center",
              background: "var(--p-color-bg-surface-secondary)",
            }}>
              <Text as="p" variant="bodySm" tone="subdued">
                Video preview unavailable —{" "}
                <a href={job.videoUrl} target="_blank" rel="noreferrer" style={{ color: "var(--p-color-text-interactive)" }}>
                  open directly
                </a>
              </Text>
            </div>
          ) : (
            <video
              src={job.videoUrl}
              controls
              autoPlay
              onError={() => setVideoError(true)}
              style={{
                width: "100%", display: "block",
                maxHeight: "420px", background: "#000",
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function LibraryPage() {
  const { jobs: initialJobs, stats: initialStats } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const revalidator = useRevalidator();

  const [jobs, setJobs] = useState<VideoJob[]>(initialJobs);
  const [stats, setStats] = useState<JobStats>(initialStats);
  const [filter, setFilter] = useState<"all" | "completed" | "in_progress" | "failed">("all");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Sync from loader revalidations
  useEffect(() => {
    setJobs(initialJobs);
    setStats(initialStats);
  }, [initialJobs, initialStats]);

  // Auto-refresh every 10s if there are in-progress jobs
  useEffect(() => {
    const hasInProgress = jobs.some((j) => j.status === "generating" || j.status === "polling");
    if (!hasInProgress) return;
    const timer = setInterval(() => revalidator.revalidate(), 10_000);
    return () => clearInterval(timer);
  }, [jobs, revalidator]);

  const handlePoll = useCallback((job: VideoJob) => {
    if (!job.operationName) return;
    fetcher.submit(
      { intent: "poll_job", jobId: job.id, operationName: job.operationName },
      { method: "POST" }
    );
  }, [fetcher]);

  const handleAddToGallery = useCallback((job: VideoJob) => {
    if (!job.videoUrl) return;
    fetcher.submit(
      { intent: "add_to_gallery", jobId: job.id, productId: job.productId, videoUrl: job.videoUrl, productTitle: job.productTitle },
      { method: "POST" }
    );
  }, [fetcher]);

  const handleDelete = useCallback((job: VideoJob) => {
    setDeletingId(job.id);
    fetcher.submit({ intent: "delete_job", jobId: job.id }, { method: "POST" });
    // Optimistic removal
    setJobs((prev) => prev.filter((j) => j.id !== job.id));
    setStats((prev) => ({
      ...prev,
      total: prev.total - 1,
      completed: job.status === "completed" ? prev.completed - 1 : prev.completed,
      inProgress: (job.status === "generating" || job.status === "polling") ? prev.inProgress - 1 : prev.inProgress,
      failed: job.status === "failed" ? prev.failed - 1 : prev.failed,
      addedToGallery: job.addedToGallery ? prev.addedToGallery - 1 : prev.addedToGallery,
    }));
  }, [fetcher]);

  const filtered = jobs.filter((j) => {
    if (filter === "all") return true;
    if (filter === "completed") return j.status === "completed";
    if (filter === "in_progress") return j.status === "generating" || j.status === "polling";
    if (filter === "failed") return j.status === "failed";
    return true;
  });

  const inProgressCount = jobs.filter((j) => j.status === "generating" || j.status === "polling").length;

  return (
    <Page
      title="Video Library"
      breadcrumbs={[{ content: "Dashboard", url: "/app" }]}
      primaryAction={{ content: "New video", url: "/app/generate" }}
    >
      <style>{`
        @keyframes shimmer {
          0% { transform: translateX(-150%); }
          100% { transform: translateX(350%); }
        }
      `}</style>

      <Layout>

        {/* ── Live banner ── */}
        {inProgressCount > 0 && (
          <Layout.Section>
            <div style={{
              padding: "12px 16px",
              borderRadius: "10px",
              background: "var(--p-color-bg-surface-selected)",
              border: "1px solid var(--p-color-border-focus)",
              display: "flex", alignItems: "center", gap: "12px",
            }}>
              <Spinner size="small" />
              <Text as="p" variant="bodySm" fontWeight="medium">
                {inProgressCount} video{inProgressCount > 1 ? "s" : ""} generating — this page refreshes automatically every 10 seconds.
              </Text>
              <div style={{ marginLeft: "auto" }}>
                <Button size="slim" icon={RefreshIcon} onClick={() => revalidator.revalidate()}>
                  Refresh now
                </Button>
              </div>
            </div>
          </Layout.Section>
        )}

        {/* ── Stats row ── */}
        <Layout.Section>
          <InlineGrid columns={{ xs: 2, md: 5 }} gap="300">
            <StatCard label="Total generated" value={stats.total} />
            <StatCard
              label="Completed"
              value={stats.completed}
              accent="#059669"
            />
            <StatCard
              label="In progress"
              value={stats.inProgress}
              accent={stats.inProgress > 0 ? "#d97706" : undefined}
            />
            <StatCard
              label="Failed"
              value={stats.failed}
              accent={stats.failed > 0 ? "#dc2626" : undefined}
            />
            <StatCard
              label="Added to store"
              value={stats.addedToGallery}
              sub={stats.completed > 0 ? `${Math.round((stats.addedToGallery / stats.completed) * 100)}% of completed` : undefined}
            />
          </InlineGrid>
        </Layout.Section>

        {/* ── Filter tabs + list ── */}
        <Layout.Section>
          <div style={{
            background: "var(--p-color-bg-surface)",
            border: "1px solid var(--p-color-border)",
            borderRadius: "12px",
            overflow: "hidden",
          }}>
            {/* Tab bar */}
            <div style={{
              display: "flex", gap: "0",
              borderBottom: "1px solid var(--p-color-border)",
              background: "var(--p-color-bg-surface-secondary)",
              overflowX: "auto",
            }}>
              {([
                { key: "all", label: "All", count: stats.total },
                { key: "in_progress", label: "In progress", count: stats.inProgress },
                { key: "completed", label: "Completed", count: stats.completed },
                { key: "failed", label: "Failed", count: stats.failed },
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setFilter(tab.key)}
                  style={{
                    padding: "12px 20px",
                    border: "none",
                    background: "none",
                    cursor: "pointer",
                    borderBottom: `2px solid ${filter === tab.key ? "#6366f1" : "transparent"}`,
                    color: filter === tab.key ? "var(--p-color-text)" : "var(--p-color-text-subdued)",
                    fontWeight: filter === tab.key ? 600 : 400,
                    fontSize: "14px",
                    display: "flex",
                    alignItems: "center",
                    gap: "7px",
                    whiteSpace: "nowrap",
                    transition: "color 0.1s",
                  }}
                >
                  {tab.label}
                  {tab.count > 0 && (
                    <span style={{
                      fontSize: "11px", fontWeight: 600,
                      background: filter === tab.key ? "#6366f1" : "var(--p-color-border)",
                      color: filter === tab.key ? "#fff" : "var(--p-color-text-subdued)",
                      borderRadius: "999px",
                      padding: "1px 7px",
                      transition: "background 0.15s, color 0.15s",
                    }}>
                      {tab.count}
                    </span>
                  )}
                </button>
              ))}

              {/* Spacer + right side meta */}
              <div style={{ flex: 1 }} />
              <div style={{ padding: "12px 16px", display: "flex", alignItems: "center" }}>
                <Text as="p" variant="bodySm" tone="subdued">
                  {filtered.length} {filtered.length === 1 ? "job" : "jobs"}
                </Text>
              </div>
            </div>

            {/* Job list */}
            <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "10px" }}>
              {filtered.length === 0 ? (
                <div style={{
                  padding: "60px 20px",
                  display: "flex", flexDirection: "column",
                  alignItems: "center", gap: "12px",
                }}>
                  <span style={{ fontSize: "40px", opacity: 0.3 }}>🎬</span>
                  <Text as="p" variant="bodyMd" fontWeight="semibold">
                    {filter === "all" ? "No videos generated yet" : `No ${filter.replace("_", " ")} videos`}
                  </Text>
                  <Text as="p" variant="bodySm" tone="subdued">
                    {filter === "all"
                      ? "Head to the Video Studio to generate your first product video."
                      : "Try a different filter above."}
                  </Text>
                  {filter === "all" && (
                    <Button variant="primary" url="/app/generate">Open Video Studio</Button>
                  )}
                </div>
              ) : (
                filtered.map((job) => (
                  <JobRow
                    key={job.id}
                    job={job}
                    onPoll={handlePoll}
                    onAddToGallery={handleAddToGallery}
                    onDelete={handleDelete}
                    fetcher={fetcher}
                  />
                ))
              )}
            </div>
          </div>
        </Layout.Section>

      </Layout>
    </Page>
  );
}