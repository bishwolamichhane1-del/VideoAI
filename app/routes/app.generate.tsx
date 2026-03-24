// app/routes/_app.generate.tsx
import { useState, useEffect, useCallback } from "react";
import { data, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { useLoaderData, useFetcher } from "react-router";
import { authenticate } from "../shopify.server";
import { aiService, type VideoGenerationResult, type BrandDNA } from "../ai.server";
import { fetchBrandHTML, PRODUCTS_QUERY, type ShopifyProduct } from "../brand.server";
import { createJob, updateJob } from "../jobs.server";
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
  TextField,
  Checkbox,
  Spinner,
  Filters,
  ChoiceList,
  Collapsible,
  SkeletonBodyText,
  SkeletonDisplayText,
  Select,
} from "@shopify/polaris";
import { RefreshIcon, ArrowLeftIcon, ChevronLeftIcon } from "@shopify/polaris-icons";

// ─── Loader ───────────────────────────────────────────────────────────────────

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const shop = session.shop;
  const response = await admin.graphql(PRODUCTS_QUERY, { variables: { first: 50 } });
  const responseJson = await response.json();
  const products: ShopifyProduct[] = responseJson.data.products.edges.map((e: any) => e.node);
  return data({ products, shop });
};

// ─── Action ───────────────────────────────────────────────────────────────────

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent") as string;

  if (intent === "analyze_brand") {
    const shop = formData.get("shop") as string;
    try {
      const html = await fetchBrandHTML(shop);
      const brandDNA = await aiService.analyzeBrandFromUrl(html, shop);
      return data({ intent, brandDNA });
    } catch (e: any) {
      return data({ intent, error: e.message });
    }
  }

  if (intent === "generate_video") {
    const productId = formData.get("productId") as string;
    const productTitle = formData.get("productTitle") as string;
    const productHandle = formData.get("productHandle") as string;
    const productDescription = formData.get("productDescription") as string;
    const imageUrl = formData.get("imageUrl") as string;
    const customPrompt = (formData.get("customPrompt") as string)?.trim() || null;
    const videoType = (formData.get("videoType") as string) || "cinematic";
    const durationSeconds = parseInt((formData.get("duration") as string) || "4", 10);
    const shop = formData.get("shop") as string;

    // Create a job record immediately (status: generating)
    const job = createJob({
      shop,
      productId,
      productTitle,
      productHandle,
      imageUrl,
      videoType,
      duration: durationSeconds,
      promptMode: customPrompt ? "custom" : "auto",
      customPrompt: customPrompt ?? undefined,
      status: "generating",
      addedToGallery: false,
    });

    try {
      const result = await aiService.generateProductVideo(
        productTitle, productDescription, imageUrl, customPrompt
      );
      if (result.status === "completed" && result.videoUrl) {
        updateJob(job.id, { status: "completed", videoUrl: result.videoUrl, completedAt: new Date().toISOString() });
      } else if (result.status === "pending" && result.operationName) {
        updateJob(job.id, { status: "polling", operationName: result.operationName });
      } else if (result.status === "failed") {
        updateJob(job.id, { status: "failed", errorMessage: result.error });
      }
      return data({ intent, result, jobId: job.id });
    } catch (e: any) {
      updateJob(job.id, { status: "failed", errorMessage: e.message });
      return data({ intent, error: e.message, jobId: job.id });
    }
  }

  if (intent === "poll_video") {
    const operationName = formData.get("operationName") as string;
    const jobId = formData.get("jobId") as string | null;
    try {
      const result = await aiService.pollVideoOperation(operationName);
      if (jobId) {
        if (result.status === "completed" && result.videoUrl) {
          updateJob(jobId, { status: "completed", videoUrl: result.videoUrl, completedAt: new Date().toISOString() });
        } else if (result.status === "failed") {
          updateJob(jobId, { status: "failed", errorMessage: result.error });
        }
      }
      return data({ intent, result });
    } catch (e: any) {
      if (jobId) updateJob(jobId, { status: "failed", errorMessage: e.message });
      return data({ intent, error: e.message });
    }
  }

  if (intent === "add_to_gallery") {
    const productId = formData.get("productId") as string;
    const videoUrl = formData.get("videoUrl") as string;
    const productTitle = formData.get("productTitle") as string;
    const jobId = formData.get("jobId") as string | null;
    try {
      const result = await aiService.addVideoToProductGallery(
        admin.graphql, productId, videoUrl, productTitle
      );
      if (result.success && jobId) updateJob(jobId, { addedToGallery: true });
      return data({ intent, result });
    } catch (e: any) {
      return data({ intent, error: e.message });
    }
  }

  return data({ error: "Unknown intent" });
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatPrice(product: ShopifyProduct) {
  const { amount, currencyCode } = product.priceRangeV2.minVariantPrice;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currencyCode })
    .format(parseFloat(amount));
}

// ─── Brand Analysis Board ─────────────────────────────────────────────────────

function BrandBoard({ shop, fetcher }: { shop: string; fetcher: any }) {
  const [open, setOpen] = useState(false);
  const [brand, setBrand] = useState<BrandDNA | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!fetcher.data) return;
    if (fetcher.data.intent === "analyze_brand") {
      setAnalyzing(false);
      if (fetcher.data.error) {
        setError(fetcher.data.error);
      } else {
        setBrand(fetcher.data.brandDNA);
        setError(null);
        setOpen(true);
      }
    }
  }, [fetcher.data]);

  const handleAnalyze = useCallback(() => {
    setAnalyzing(true);
    setError(null);
    fetcher.submit({ intent: "analyze_brand", shop }, { method: "POST" });
  }, [fetcher, shop]);

  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack align="space-between" blockAlign="center">
          <BlockStack gap="050">
            <InlineStack gap="200" blockAlign="center">
              <Text as="h2" variant="headingMd">Brand Analysis</Text>
              {brand && <Badge tone="success">Complete</Badge>}
            </InlineStack>
            <Text as="p" variant="bodySm" tone="subdued">
              Gemini 2.5 Flash scans your storefront and extracts your brand identity.
            </Text>
          </BlockStack>

          <InlineStack gap="200">
            {brand && (
              <Button size="slim" icon={RefreshIcon} onClick={() => { setBrand(null); setOpen(false); }}>
                Reset
              </Button>
            )}
            <Button
              variant={brand ? "secondary" : "primary"}
              size="slim"
              loading={analyzing}
              onClick={brand ? () => setOpen((v) => !v) : handleAnalyze}
            >
              {analyzing ? "Analyzing…" : brand ? (open ? "Hide results" : "Show results") : "Analyze my brand"}
            </Button>
          </InlineStack>
        </InlineStack>

        {error && (
          <Banner tone="critical" title="Analysis failed">
            <Text as="p" variant="bodySm">{error}</Text>
          </Banner>
        )}

        {analyzing && (
          <div>
            <Divider />
            <Box paddingBlockStart="400">
              <BlockStack gap="400">
                <SkeletonDisplayText size="small" />
                <SkeletonBodyText lines={2} />
                <InlineGrid columns={4} gap="400">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} style={{ height: "60px", borderRadius: "8px", background: "var(--p-color-bg-surface-secondary)" }} />
                  ))}
                </InlineGrid>
              </BlockStack>
            </Box>
          </div>
        )}

        <Collapsible open={open && !!brand} id="brand-board">
          {brand && (
            <BlockStack gap="500">
              <Divider />
              <InlineGrid columns={{ xs: 1, sm: 2, md: 4 }} gap="400">
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">Brand name</Text>
                  <Text as="p" variant="bodyMd" fontWeight="semibold">{brand.brandName}</Text>
                </BlockStack>
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">Domain</Text>
                  <Text as="p" variant="bodyMd" fontWeight="semibold">{shop}</Text>
                </BlockStack>
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">Target audience</Text>
                  <Text as="p" variant="bodyMd" fontWeight="semibold">{brand.targetAudience}</Text>
                </BlockStack>
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">Product category</Text>
                  <Text as="p" variant="bodyMd" fontWeight="semibold">{brand.productCategory}</Text>
                </BlockStack>
              </InlineGrid>

              <Divider />

              <InlineGrid columns={{ xs: 1, md: 2 }} gap="400">
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">Tagline / Motto</Text>
                  <div style={{
                    background: "var(--p-color-bg-surface-secondary)",
                    borderRadius: "8px", padding: "12px 14px",
                    borderLeft: `3px solid ${brand.colorPalette?.primary || "#006fbb"}`,
                  }}>
                    <Text as="p" variant="bodyMd" fontWeight="medium">"{brand.tagline}"</Text>
                  </div>
                </BlockStack>
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">Brand mission</Text>
                  <div style={{ background: "var(--p-color-bg-surface-secondary)", borderRadius: "8px", padding: "12px 14px" }}>
                    <Text as="p" variant="bodySm" tone="subdued">{brand.mission}</Text>
                  </div>
                </BlockStack>
              </InlineGrid>

              <Divider />

              <BlockStack gap="200">
                <Text as="p" variant="bodySm" tone="subdued">Color palette</Text>
                <InlineStack gap="300" blockAlign="center" wrap>
                  {[
                    { label: "Primary", value: brand.colorPalette?.primary },
                    { label: "Secondary", value: brand.colorPalette?.secondary },
                    { label: "Accent", value: brand.colorPalette?.accent },
                    { label: "Background", value: brand.colorPalette?.background },
                    { label: "Text", value: brand.colorPalette?.text },
                  ].map((swatch) =>
                    swatch.value ? (
                      <div key={swatch.label} style={{ textAlign: "center" }}>
                        <div style={{
                          width: "44px", height: "44px", borderRadius: "10px",
                          background: swatch.value, border: "1px solid rgba(0,0,0,0.1)",
                          boxShadow: "0 2px 6px rgba(0,0,0,0.12)", marginBottom: "4px",
                        }} />
                        <Text as="p" variant="bodySm" tone="subdued">{swatch.label}</Text>
                        <Text as="p" variant="bodySm" tone="subdued">{swatch.value.toUpperCase()}</Text>
                      </div>
                    ) : null
                  )}
                  {brand.colorPalette?.hex?.slice(0, 6).map((hex, i) => (
                    <div key={`hex-${i}`} title={hex} style={{
                      width: "32px", height: "32px", borderRadius: "8px",
                      background: hex, border: "1px solid rgba(0,0,0,0.1)", cursor: "default",
                    }} />
                  ))}
                </InlineStack>
              </BlockStack>

              <Divider />

              <InlineGrid columns={{ xs: 1, sm: 2, md: 4 }} gap="400">
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">Visual style</Text>
                  <div style={{ background: "#f0f7ff", borderRadius: "8px", padding: "10px 12px" }}>
                    <Text as="p" variant="bodySm" fontWeight="semibold">{brand.visualStyle}</Text>
                  </div>
                </BlockStack>
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">Cinematic style</Text>
                  <div style={{ background: "#f6f0ff", borderRadius: "8px", padding: "10px 12px" }}>
                    <Text as="p" variant="bodySm" fontWeight="semibold">{brand.cinematicStyle}</Text>
                  </div>
                </BlockStack>
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">Typography</Text>
                  <div style={{ background: "#fff8f0", borderRadius: "8px", padding: "10px 12px" }}>
                    <Text as="p" variant="bodySm" fontWeight="semibold">
                      {brand.typography?.style} · {brand.typography?.mood}
                    </Text>
                  </div>
                </BlockStack>
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">Personality</Text>
                  <InlineStack gap="150" wrap>
                    {brand.personality?.slice(0, 4).map((trait) => (
                      <Badge key={trait}>{trait}</Badge>
                    ))}
                  </InlineStack>
                </BlockStack>
              </InlineGrid>

              {brand.keywords?.length > 0 && (
                <BlockStack gap="150">
                  <Text as="p" variant="bodySm" tone="subdued">Brand keywords</Text>
                  <InlineStack gap="150" wrap>
                    {brand.keywords.map((kw) => (
                      <Badge tone="info" key={kw}>{kw}</Badge>
                    ))}
                  </InlineStack>
                </BlockStack>
              )}
            </BlockStack>
          )}
        </Collapsible>
      </BlockStack>
    </Card>
  );
}

// ─── Video Control Panel (right side) ────────────────────────────────────────

function VideoControlPanel({
  product,
  imageUrl,
  fetcher,
  onClose,
  shop,
}: {
  product: ShopifyProduct;
  imageUrl: string;
  fetcher: any;
  onClose: () => void;
  shop: string;
}) {
  const [operationName, setOperationName] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [pollInterval, setPollInterval] = useState<ReturnType<typeof setInterval> | null>(null);
  const [status, setStatus] = useState<"idle" | "generating" | "polling" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rawResponse, setRawResponse] = useState<any>(null);
  const [addingToGallery, setAddingToGallery] = useState(false);
  const [addedToGallery, setAddedToGallery] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);

  // Controls
  const [customPrompt, setCustomPrompt] = useState("");
  const [useCustomPrompt, setUseCustomPrompt] = useState(false);
  const [videoDuration, setVideoDuration] = useState("4");
  const [videoType, setVideoType] = useState("cinematic");
  const [addToStore, setAddToStore] = useState(true);
  const [makePrimaryMedia, setMakePrimaryMedia] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);

  useEffect(() => {
    if (!fetcher.data) return;

    if (fetcher.data.intent === "generate_video") {
      if (fetcher.data.jobId) setJobId(fetcher.data.jobId);
      if (fetcher.data.error) { setStatus("error"); setErrorMsg(fetcher.data.error); return; }
      const result: VideoGenerationResult = fetcher.data.result;
      if (result.status === "completed" && result.videoUrl) {
        setVideoUrl(result.videoUrl); setStatus("done");
      } else if (result.status === "pending" && result.operationName) {
        setOperationName(result.operationName); setStatus("polling");
      } else if (result.status === "failed") {
        setStatus("error"); setErrorMsg(result.error || "Generation failed");
        setRawResponse((result as any)._rawDone ?? null);
      }
    }

    if (fetcher.data.intent === "poll_video") {
      if (fetcher.data.error) { setStatus("error"); setErrorMsg(fetcher.data.error); return; }
      const result: VideoGenerationResult = fetcher.data.result;
      if (result.status === "completed" && result.videoUrl) {
        setVideoUrl(result.videoUrl); setStatus("done");
        if (pollInterval) clearInterval(pollInterval);
      } else if (result.status === "failed") {
        setStatus("error"); setErrorMsg(result.error || "Video failed");
        setRawResponse((result as any)._rawDone ?? null);
        if (pollInterval) clearInterval(pollInterval);
      }
    }

    if (fetcher.data.intent === "add_to_gallery") {
      setAddingToGallery(false);
      if (fetcher.data.error || fetcher.data.result?.error) {
        setGalleryError(fetcher.data.error || fetcher.data.result?.error);
      } else {
        setAddedToGallery(true); setGalleryError(null);
      }
    }
  }, [fetcher.data]);

  useEffect(() => {
    if (status === "polling" && operationName) {
      const interval = setInterval(() => {
        fetcher.submit(
          { intent: "poll_video", operationName, ...(jobId ? { jobId } : {}) },
          { method: "POST" }
        );
      }, 8000);
      setPollInterval(interval);
      return () => clearInterval(interval);
    }
  }, [status, operationName, jobId]);

  const handleGenerate = useCallback(() => {
    setStatus("generating");
    setErrorMsg(null);
    setRawResponse(null);
    setJobId(null);
    fetcher.submit({
      intent: "generate_video",
      shop,
      productId: product.id,
      productHandle: product.handle,
      productTitle: product.title,
      productDescription: product.description || "",
      imageUrl,
      customPrompt: useCustomPrompt ? customPrompt : "",
      videoType,
      duration: videoDuration,
    }, { method: "POST" });
  }, [fetcher, product, imageUrl, useCustomPrompt, customPrompt, videoType, videoDuration]);

  const handleReset = useCallback(() => {
    setStatus("idle");
    setVideoUrl(null);
    setAddedToGallery(false);
    setGalleryError(null);
    setErrorMsg(null);
    setRawResponse(null);
    setJobId(null);
  }, []);

  const isWorking = status === "generating" || status === "polling";

  const sectionLabel = (label: string) => (
    <div style={{ marginBottom: "6px" }}>
      <Text as="p" variant="bodySm" tone="subdued" fontWeight="medium">{label}</Text>
    </div>
  );

  return (
    <div style={{
      height: "100%",
      display: "flex",
      flexDirection: "column",
      gap: "0",
    }}>
      {/* Header */}
      <div style={{
        padding: "16px 20px",
        borderBottom: "1px solid var(--p-color-border)",
        background: "var(--p-color-bg-surface)",
      }}>
        <Text as="h2" variant="headingMd">Video Generation</Text>
        <Text as="p" variant="bodySm" tone="subdued">Configure and generate a product video</Text>
      </div>

      {/* Scrollable content */}
      <div style={{ flex: 1, overflowY: "auto", padding: "20px" }}>
        <BlockStack gap="500">

          {/* ── Video Type ── */}
          <div>
            {sectionLabel("Video type")}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {[
                { value: "cinematic", label: "Cinematic", desc: "Smooth camera, shallow depth of field" },
                { value: "product_showcase", label: "Product showcase", desc: "360° orbit, clean background" },
                { value: "lifestyle", label: "Lifestyle", desc: "In-context, aspirational setting" },
                { value: "macro", label: "Macro / Detail", desc: "Extreme close-up, texture focus" },
              ].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setVideoType(opt.value)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: `1px solid ${videoType === opt.value ? "var(--p-color-border-focus)" : "var(--p-color-border)"}`,
                    background: videoType === opt.value ? "var(--p-color-bg-surface-selected)" : "var(--p-color-bg-surface)",
                    cursor: "pointer",
                    textAlign: "left",
                    width: "100%",
                    transition: "border-color 0.1s, background 0.1s",
                  }}
                >
                  <div style={{
                    width: "16px", height: "16px", borderRadius: "50%", flexShrink: 0,
                    border: `2px solid ${videoType === opt.value ? "var(--p-color-border-focus)" : "var(--p-color-border-secondary)"}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    {videoType === opt.value && (
                      <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: "var(--p-color-border-focus)" }} />
                    )}
                  </div>
                  <div>
                    <Text as="p" variant="bodySm" fontWeight={videoType === opt.value ? "semibold" : "regular"}>{opt.label}</Text>
                    <Text as="p" variant="bodySm" tone="subdued">{opt.desc}</Text>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <Divider />

          {/* ── Duration ── */}
          <div>
            {sectionLabel("Duration")}
            <div style={{ display: "flex", gap: "8px" }}>
              {["4", "8", "10"].map((sec) => (
                <button
                  key={sec}
                  onClick={() => setVideoDuration(sec)}
                  style={{
                    flex: 1,
                    padding: "8px 0",
                    borderRadius: "8px",
                    border: `1px solid ${videoDuration === sec ? "var(--p-color-border-focus)" : "var(--p-color-border)"}`,
                    background: videoDuration === sec ? "var(--p-color-bg-surface-selected)" : "var(--p-color-bg-surface)",
                    cursor: "pointer",
                    fontSize: "13px",
                    fontWeight: videoDuration === sec ? 600 : 400,
                    color: "var(--p-color-text)",
                    transition: "border-color 0.1s, background 0.1s",
                  }}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <Divider />

          {/* ── Prompt ── */}
          <div>
            {sectionLabel("Prompt")}
            <BlockStack gap="300">
              <div
                onClick={() => setUseCustomPrompt(false)}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: `1px solid ${!useCustomPrompt ? "var(--p-color-border-focus)" : "var(--p-color-border)"}`,
                  background: !useCustomPrompt ? "var(--p-color-bg-surface-selected)" : "var(--p-color-bg-surface)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "10px",
                }}
              >
                <div style={{
                  width: "16px", height: "16px", borderRadius: "50%", flexShrink: 0, marginTop: "1px",
                  border: `2px solid ${!useCustomPrompt ? "var(--p-color-border-focus)" : "var(--p-color-border-secondary)"}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  {!useCustomPrompt && (
                    <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: "var(--p-color-border-focus)" }} />
                  )}
                </div>
                <div>
                  <Text as="p" variant="bodySm" fontWeight={!useCustomPrompt ? "semibold" : "regular"}>Auto-generate</Text>
                  <Text as="p" variant="bodySm" tone="subdued">Gemini 2.5 Flash crafts the best prompt from your product data</Text>
                </div>
              </div>

              <div
                onClick={() => setUseCustomPrompt(true)}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: `1px solid ${useCustomPrompt ? "var(--p-color-border-focus)" : "var(--p-color-border)"}`,
                  background: useCustomPrompt ? "var(--p-color-bg-surface-selected)" : "var(--p-color-bg-surface)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "10px",
                }}
              >
                <div style={{
                  width: "16px", height: "16px", borderRadius: "50%", flexShrink: 0, marginTop: "1px",
                  border: `2px solid ${useCustomPrompt ? "var(--p-color-border-focus)" : "var(--p-color-border-secondary)"}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  {useCustomPrompt && (
                    <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: "var(--p-color-border-focus)" }} />
                  )}
                </div>
                <div>
                  <Text as="p" variant="bodySm" fontWeight={useCustomPrompt ? "semibold" : "regular"}>Custom prompt</Text>
                  <Text as="p" variant="bodySm" tone="subdued">Write your own cinematic description</Text>
                </div>
              </div>

              {useCustomPrompt && (
                <TextField
                  label=""
                  labelHidden
                  value={customPrompt}
                  onChange={setCustomPrompt}
                  multiline={4}
                  placeholder="e.g. Slow macro orbit around the product on a slate surface, warm rim lighting, shallow depth of field, cinematic grade."
                  helpText="Describe camera movement, lighting, setting, and mood."
                  autoComplete="off"
                />
              )}
            </BlockStack>
          </div>

          <Divider />

          {/* ── Publishing options ── */}
          <div>
            {sectionLabel("Publishing")}
            <BlockStack gap="300">
              <div style={{
                padding: "12px 14px",
                borderRadius: "8px",
                border: "1px solid var(--p-color-border)",
                background: "var(--p-color-bg-surface)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}>
                <div>
                  <Text as="p" variant="bodySm" fontWeight="medium">Add to store</Text>
                  <Text as="p" variant="bodySm" tone="subdued">Push to product media gallery on completion</Text>
                </div>
                <ToggleSwitch value={addToStore} onChange={setAddToStore} />
              </div>

              <div style={{
                padding: "12px 14px",
                borderRadius: "8px",
                border: "1px solid var(--p-color-border)",
                background: addToStore ? "var(--p-color-bg-surface)" : "var(--p-color-bg-surface-disabled)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                opacity: addToStore ? 1 : 0.5,
              }}>
                <div>
                  <Text as="p" variant="bodySm" fontWeight="medium">Make primary media</Text>
                  <Text as="p" variant="bodySm" tone="subdued">Set as the first media shown on the product page</Text>
                </div>
                <ToggleSwitch value={makePrimaryMedia && addToStore} onChange={(v) => addToStore && setMakePrimaryMedia(v)} />
              </div>
            </BlockStack>
          </div>

          <Divider />

          {/* ── Status states ── */}

          {isWorking && (
            <div style={{
              background: "var(--p-color-bg-surface-secondary)",
              borderRadius: "10px",
              padding: "28px 20px",
              display: "flex", flexDirection: "column",
              alignItems: "center", gap: "12px",
              border: "1px solid var(--p-color-border)",
            }}>
              <Spinner size="large" />
              <BlockStack gap="050">
                <Text as="p" variant="bodyMd" fontWeight="semibold" alignment="center">
                  {status === "generating" ? "Building prompt with Gemini…" : "Veo 3 is rendering…"}
                </Text>
                <Text as="p" variant="bodySm" tone="subdued" alignment="center">
                  {status === "polling" ? "Usually 60–120 seconds. Checking every 8s." : "Composing the perfect prompt."}
                </Text>
              </BlockStack>
              {status === "polling" && (
                <div style={{
                  width: "100%", height: "3px", borderRadius: "99px",
                  background: "var(--p-color-border)", overflow: "hidden",
                }}>
                  <div style={{
                    height: "100%", width: "40%", borderRadius: "99px",
                    background: "linear-gradient(90deg, #6366f1, #34d399)",
                    animation: "shimmer 1.8s ease-in-out infinite",
                  }} />
                </div>
              )}
              <style>{`
                @keyframes shimmer {
                  0% { transform: translateX(-150%); }
                  100% { transform: translateX(350%); }
                }
              `}</style>
            </div>
          )}

          {status === "error" && errorMsg && (
            <Banner tone="critical" title="Generation failed">
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">{errorMsg}</Text>
                {rawResponse && (
                  <details>
                    <summary style={{ cursor: "pointer", fontSize: "12px", userSelect: "none" }}>Show raw response</summary>
                    <pre style={{
                      fontSize: "11px", marginTop: "8px", whiteSpace: "pre-wrap", wordBreak: "break-all",
                      background: "var(--p-color-bg-surface-secondary)", padding: "8px", borderRadius: "6px",
                    }}>
                      {JSON.stringify(rawResponse, null, 2)}
                    </pre>
                  </details>
                )}
              </BlockStack>
            </Banner>
          )}

          {status === "done" && videoUrl && (
            <BlockStack gap="400">
              <div style={{
                borderRadius: "10px", overflow: "hidden",
                border: "1px solid var(--p-color-border)", background: "#000",
              }}>
                <video
                  src={videoUrl}
                  controls
                  autoPlay
                  style={{ width: "100%", display: "block" }}
                />
              </div>
              {galleryError && (
                <Banner tone="critical" title="Failed to add to gallery">
                  <Text as="p" variant="bodySm">{galleryError}</Text>
                </Banner>
              )}
              {addedToGallery && (
                <Banner tone="success" title="Added to gallery">
                  <Text as="p" variant="bodySm">
                    <strong>{product.title}</strong>'s media gallery has been updated.
                  </Text>
                </Banner>
              )}
            </BlockStack>
          )}

        </BlockStack>
      </div>

      {/* ── Footer actions ── */}
      <div style={{
        padding: "14px 20px",
        borderTop: "1px solid var(--p-color-border)",
        background: "var(--p-color-bg-surface)",
        display: "flex",
        gap: "10px",
        flexDirection: "column",
      }}>
        {status === "done" && videoUrl ? (
          <BlockStack gap="200">
            <InlineStack gap="200">
              <a
                href={videoUrl}
                download={`${product.handle}-video.mp4`}
                style={{ textDecoration: "none", flex: 1 }}
              >
                <Button fullWidth>Download</Button>
              </a>
              {!addedToGallery && (
                <div style={{ flex: 1 }}>
                  <Button
                    variant="primary"
                    fullWidth
                    loading={addingToGallery}
                    onClick={() => {
                      if (addedToGallery || addingToGallery) return;
                      setAddingToGallery(true);
                      setGalleryError(null);
                      fetcher.submit(
                        { intent: "add_to_gallery", productId: product.id, videoUrl, productTitle: product.title, ...(jobId ? { jobId } : {}) },
                        { method: "POST" }
                      );
                    }}
                  >
                    Add to gallery
                  </Button>
                </div>
              )}
            </InlineStack>
            <Button variant="tertiary" onClick={handleReset} fullWidth>Generate another</Button>
          </BlockStack>
        ) : (
          <BlockStack gap="150">
            <Button
              variant="primary"
              size="large"
              fullWidth
              loading={isWorking}
              disabled={isWorking || !imageUrl || (useCustomPrompt && !customPrompt.trim())}
              onClick={status === "error" ? handleReset : handleGenerate}
            >
              {isWorking ? "Generating…" : status === "error" ? "Try again" : "Generate video"}
            </Button>
            {!imageUrl && !isWorking && (
              <Text as="p" variant="bodySm" tone="subdued" alignment="center">
                ← Check an image on the left to continue
              </Text>
            )}
          </BlockStack>
        )}
      </div>
    </div>
  );
}

// ─── Simple Toggle Switch ─────────────────────────────────────────────────────

function ToggleSwitch({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!value)}
      style={{
        width: "40px", height: "22px", borderRadius: "11px", border: "none",
        background: value ? "#4f46e5" : "var(--p-color-border)",
        cursor: "pointer", padding: "2px", flexShrink: 0,
        transition: "background 0.2s",
        position: "relative",
      }}
    >
      <div style={{
        width: "18px", height: "18px", borderRadius: "50%", background: "#fff",
        boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
        transform: value ? "translateX(18px)" : "translateX(0)",
        transition: "transform 0.2s",
      }} />
    </button>
  );
}

// ─── Product Detail Panel (left side) ────────────────────────────────────────

function ProductDetailPanel({
  product,
  selectedImage,
  onSelectImage,
}: {
  product: ShopifyProduct;
  selectedImage: string;        // "" means nothing checked yet
  onSelectImage: (url: string) => void;
}) {
  const images = product.images.edges.map((e) => e.node);
  const isActive = product.status === "ACTIVE";
  const [preview, setPreview] = useState<string>(
    product.featuredImage?.url || images[0]?.url || ""
  );

  // When user picks a new checkbox keep the large preview in sync
  const handleCheck = (url: string) => {
    onSelectImage(url);
    setPreview(url);
  };

  // Clicking the image tile (not the checkbox) only updates the preview
  const handleTileClick = (url: string) => {
    setPreview(url);
  };

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Header */}
      <div style={{
        padding: "16px 20px",
        borderBottom: "1px solid var(--p-color-border)",
        background: "var(--p-color-bg-surface)",
      }}>
        <InlineStack gap="200" blockAlign="center">
          <Text as="h2" variant="headingMd" truncate>{product.title}</Text>
          <Badge tone={isActive ? "success" : "new"}>{isActive ? "Active" : "Draft"}</Badge>
        </InlineStack>
        <Text as="p" variant="bodySm" tone="subdued">{product.handle}</Text>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: "20px" }}>
        <BlockStack gap="500">

          {/* ── Large preview ── */}
          <div style={{
            borderRadius: "10px",
            overflow: "hidden",
            border: "1px solid var(--p-color-border)",
            background: "var(--p-color-bg-surface-secondary)",
            aspectRatio: "4/3",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}>
            {preview ? (
              <img
                src={preview}
                alt={product.title}
                style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
              />
            ) : (
              <div style={{ textAlign: "center", opacity: 0.4 }}>
                <div style={{ fontSize: "32px", marginBottom: "8px" }}>🖼️</div>
                <Text as="p" variant="bodySm" tone="subdued">No image</Text>
              </div>
            )}
          </div>

          <Divider />

          {/* ── Media assets grid with checkbox ── */}
          <div>
            <div style={{ marginBottom: "10px" }}>
              <InlineStack align="space-between" blockAlign="center">
                <Text as="p" variant="bodySm" tone="subdued" fontWeight="medium">
                  Media assets — select one to generate a video from
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  {images.length} {images.length === 1 ? "image" : "images"}
                </Text>
              </InlineStack>
            </div>

            {images.length === 0 ? (
              <div style={{
                padding: "24px", borderRadius: "8px",
                border: "1px dashed var(--p-color-border)",
                textAlign: "center",
              }}>
                <Text as="p" variant="bodySm" tone="subdued">No media attached to this product.</Text>
              </div>
            ) : (
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))",
                gap: "10px",
              }}>
                {images.map((img, i) => {
                  const isChecked = selectedImage === img.url;
                  const isPreviewing = preview === img.url;
                  return (
                    <div
                      key={i}
                      onClick={() => handleTileClick(img.url)}
                      style={{
                        position: "relative",
                        borderRadius: "8px",
                        overflow: "hidden",
                        border: `2px solid ${isChecked ? "#6366f1" : isPreviewing ? "var(--p-color-border-focus)" : "var(--p-color-border)"}`,
                        background: "var(--p-color-bg-surface-secondary)",
                        cursor: "pointer",
                        aspectRatio: "1/1",
                        transition: "border-color 0.15s",
                        boxShadow: isChecked ? "0 0 0 3px rgba(99,102,241,0.15)" : "none",
                      }}
                    >
                      <img
                        src={img.url}
                        alt={img.altText || `Image ${i + 1}`}
                        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                      />

                      {/* Dark overlay on hover / selected */}
                      {isChecked && (
                        <div style={{
                          position: "absolute", inset: 0,
                          background: "rgba(99,102,241,0.12)",
                          pointerEvents: "none",
                        }} />
                      )}

                      {/* Featured badge */}
                      {i === 0 && (
                        <div style={{
                          position: "absolute", top: "6px", left: "6px",
                          background: "rgba(0,0,0,0.55)",
                          backdropFilter: "blur(4px)",
                          borderRadius: "4px",
                          padding: "1px 6px",
                        }}>
                          <span style={{ color: "#fff", fontSize: "10px", fontWeight: 600 }}>Featured</span>
                        </div>
                      )}

                      {/* Checkbox — bottom-right corner */}
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          // Toggle: uncheck if already selected
                          handleCheck(isChecked ? "" : img.url);
                        }}
                        style={{
                          position: "absolute", bottom: "6px", right: "6px",
                          width: "20px", height: "20px",
                          borderRadius: "5px",
                          background: isChecked ? "#6366f1" : "rgba(255,255,255,0.92)",
                          border: `2px solid ${isChecked ? "#6366f1" : "rgba(0,0,0,0.2)"}`,
                          display: "flex", alignItems: "center", justifyContent: "center",
                          cursor: "pointer",
                          boxShadow: "0 1px 4px rgba(0,0,0,0.18)",
                          transition: "background 0.15s, border-color 0.15s",
                          zIndex: 2,
                        }}
                      >
                        {isChecked && (
                          <svg width="11" height="9" viewBox="0 0 11 9" fill="none">
                            <path d="M1 4L4 7.5L10 1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Selection hint */}
            <div style={{ marginTop: "8px" }}>
              {selectedImage ? (
                <InlineStack gap="150" blockAlign="center">
                  <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#6366f1", flexShrink: 0 }} />
                  <Text as="p" variant="bodySm" tone="subdued">
                    1 image selected as video anchor
                  </Text>
                </InlineStack>
              ) : (
                <InlineStack gap="150" blockAlign="center">
                  <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--p-color-border)", flexShrink: 0 }} />
                  <Text as="p" variant="bodySm" tone="subdued">
                    Check an image above to enable video generation
                  </Text>
                </InlineStack>
              )}
            </div>
          </div>

          <Divider />

          {/* ── Product meta ── */}
          <BlockStack gap="300">
            <InlineGrid columns={2} gap="300">
              <BlockStack gap="050">
                <Text as="p" variant="bodySm" tone="subdued">Price</Text>
                <Text as="p" variant="bodyMd" fontWeight="semibold">{formatPrice(product)}</Text>
              </BlockStack>
              <BlockStack gap="050">
                <Text as="p" variant="bodySm" tone="subdued">Type</Text>
                <Text as="p" variant="bodyMd">{product.productType || "—"}</Text>
              </BlockStack>
            </InlineGrid>

            {product.tags?.length > 0 && (
              <BlockStack gap="100">
                <Text as="p" variant="bodySm" tone="subdued">Tags</Text>
                <InlineStack gap="150" wrap>
                  {product.tags.slice(0, 8).map((tag) => (
                    <span
                      key={tag}
                      style={{
                        fontSize: "11px", fontWeight: 500,
                        padding: "2px 8px", borderRadius: "4px",
                        background: "var(--p-color-bg-surface-secondary)",
                        border: "1px solid var(--p-color-border)",
                        color: "var(--p-color-text-subdued)",
                      }}
                    >
                      {tag}
                    </span>
                  ))}
                  {product.tags.length > 8 && (
                    <Text as="p" variant="bodySm" tone="subdued">+{product.tags.length - 8} more</Text>
                  )}
                </InlineStack>
              </BlockStack>
            )}
          </BlockStack>

          {product.description && (
            <>
              <Divider />
              <BlockStack gap="100">
                <Text as="p" variant="bodySm" tone="subdued">Description</Text>
                <Text as="p" variant="bodySm">{product.description}</Text>
              </BlockStack>
            </>
          )}

        </BlockStack>
      </div>
    </div>
  );
}

// ─── Product Card (catalog grid) ─────────────────────────────────────────────

function ProductCard({
  product,
  isSelected,
  onSelect,
}: {
  product: ShopifyProduct;
  isSelected: boolean;
  onSelect: (product: ShopifyProduct, imageUrl: string) => void;
}) {
  const images = product.images.edges.map((e) => e.node);
  const defaultImage = product.featuredImage?.url || images[0]?.url || "";
  const [hovered, setHovered] = useState(false);
  const isActive = product.status === "ACTIVE";

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => onSelect(product, defaultImage)}
      style={{
        background: "var(--p-color-bg-surface)",
        borderRadius: "10px",
        border: `2px solid ${isSelected ? "#6366f1" : hovered ? "var(--p-color-border-hover)" : "var(--p-color-border)"}`,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        cursor: "pointer",
        transition: "border-color 0.15s ease, box-shadow 0.15s ease",
        boxShadow: isSelected
          ? "0 0 0 3px rgba(99,102,241,0.15)"
          : hovered
          ? "0 4px 12px rgba(0,0,0,0.08)"
          : "0 1px 3px rgba(0,0,0,0.04)",
      }}
    >
      {/* Image */}
      <div style={{ position: "relative", background: "#f4f4f5" }}>
        {defaultImage ? (
          <img
            src={defaultImage}
            alt={product.title}
            style={{
              width: "100%", height: "180px", objectFit: "cover", display: "block",
              transition: "transform 0.3s ease",
              transform: hovered ? "scale(1.03)" : "scale(1)",
            }}
          />
        ) : (
          <div style={{
            height: "180px", display: "flex", alignItems: "center",
            justifyContent: "center", background: "var(--p-color-bg-surface-secondary)",
          }}>
            <span style={{ fontSize: "24px", opacity: 0.3 }}>🖼️</span>
          </div>
        )}

        {/* Status badge */}
        <div style={{ position: "absolute", top: "8px", left: "8px" }}>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: "4px",
            background: isActive ? "rgba(16,185,129,0.9)" : "rgba(107,114,128,0.82)",
            backdropFilter: "blur(4px)", borderRadius: "999px", padding: "2px 8px",
          }}>
            <div style={{
              width: "5px", height: "5px", borderRadius: "50%", background: "#fff",
            }} />
            <span style={{ color: "#fff", fontSize: "10px", fontWeight: 600 }}>
              {isActive ? "Active" : "Draft"}
            </span>
          </div>
        </div>

        {/* Selected indicator */}
        {isSelected && (
          <div style={{ position: "absolute", top: "8px", right: "8px" }}>
            <div style={{
              width: "22px", height: "22px", borderRadius: "50%",
              background: "#6366f1", display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <span style={{ color: "#fff", fontSize: "12px", lineHeight: 1 }}>✓</span>
            </div>
          </div>
        )}
      </div>

      {/* Info */}
      <div style={{ padding: "10px 12px 12px", flex: 1, display: "flex", flexDirection: "column", gap: "4px" }}>
        <Text as="p" variant="bodySm" fontWeight="semibold" truncate>{product.title}</Text>
        <InlineStack gap="200" blockAlign="center">
          <Text as="p" variant="bodySm" tone="subdued">{formatPrice(product)}</Text>
          {product.productType && (
            <span style={{
              fontSize: "10px", color: "var(--p-color-text-subdued)",
              background: "var(--p-color-bg-surface-secondary)",
              padding: "1px 6px", borderRadius: "3px",
              border: "1px solid var(--p-color-border)",
              maxWidth: "80px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {product.productType}
            </span>
          )}
        </InlineStack>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function GeneratePage() {
  const { products, shop } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();

  const [selectedProduct, setSelectedProduct] = useState<ShopifyProduct | null>(null);
  const [selectedImage, setSelectedImage] = useState<string>("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string[]>([]);

  const filtered = products.filter((p) => {
    const q = search.toLowerCase();
    const matchSearch = p.title.toLowerCase().includes(q) || p.productType.toLowerCase().includes(q);
    const matchFilter = statusFilter.length === 0 || statusFilter.includes(p.status);
    return matchSearch && matchFilter;
  });

  const appliedFilters = statusFilter.map((val) => ({
    key: "status",
    label: val === "ACTIVE" ? "Active" : "Draft",
    onRemove: () => setStatusFilter((prev) => prev.filter((s) => s !== val)),
  }));

  const handleSelectProduct = (product: ShopifyProduct, _imageUrl: string) => {
    setSelectedProduct(product);
    setSelectedImage(""); // no image pre-checked; user must explicitly check one
  };

  const handleBack = () => {
    setSelectedProduct(null);
    setSelectedImage("");
  };

  return (
    <Page
      title="Video Studio"
      breadcrumbs={[{ content: "Dashboard", url: "/app" }]}
    >
      <Layout>

        {/* ── Brand Analysis Board ── */}
        <Layout.Section>
          <BrandBoard shop={shop} fetcher={fetcher} />
        </Layout.Section>

        {/* ── Main area: split panel or catalog ── */}
        <Layout.Section>
          {selectedProduct ? (
            /* ── Split panel: product detail + video controls ── */
            <div>
              {/* Back nav */}
              <div style={{ marginBottom: "12px" }}>
                <button
                  onClick={handleBack}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: "6px",
                    background: "none", border: "none", cursor: "pointer", padding: "4px 0",
                    color: "var(--p-color-text-subdued)", fontSize: "13px",
                    fontWeight: 500,
                  }}
                >
                  <span style={{ fontSize: "16px", lineHeight: 1 }}>←</span>
                  Back to catalog
                </button>
              </div>

              {/* Split layout */}
              <div style={{
                display: "grid",
                gridTemplateColumns: "1fr",
                gap: "0",
                background: "var(--p-color-bg-surface)",
                border: "1px solid var(--p-color-border)",
                borderRadius: "12px",
                overflow: "hidden",
                // On wider screens: 70/30 split
              }}>
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(0, 7fr) minmax(0, 3fr)",
                }}>
                  {/* Left: product detail */}
                  <div style={{
                    borderRight: "1px solid var(--p-color-border)",
                    minHeight: "600px",
                  }}>
                    <ProductDetailPanel
                      product={selectedProduct}
                      selectedImage={selectedImage}
                      onSelectImage={setSelectedImage}
                    />
                  </div>

                  {/* Right: video controls */}
                  <div style={{ minHeight: "600px" }}>
                    <VideoControlPanel
                      key={selectedProduct.id + selectedImage}
                      product={selectedProduct}
                      imageUrl={selectedImage}
                      fetcher={fetcher}
                      onClose={handleBack}
                      shop={shop}
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ── Product catalog grid ── */
            <div>
              <div style={{ marginBottom: "14px" }}>
                <InlineStack align="space-between" blockAlign="center">
                  <BlockStack gap="050">
                    <Text as="h2" variant="headingLg">Your catalog</Text>
                    <Text as="p" variant="bodySm" tone="subdued">
                      Click any product to open it and generate a video.
                    </Text>
                  </BlockStack>
                  <div style={{
                    background: "var(--p-color-bg-surface-secondary)",
                    border: "1px solid var(--p-color-border)",
                    borderRadius: "8px", padding: "6px 14px",
                    display: "flex", alignItems: "center", gap: "6px",
                  }}>
                    <Text as="p" variant="bodySm" tone="subdued">
                      {filtered.length} {filtered.length === 1 ? "product" : "products"}
                    </Text>
                  </div>
                </InlineStack>
              </div>

              <div style={{
                background: "var(--p-color-bg-surface)",
                borderRadius: "12px",
                border: "1px solid var(--p-color-border)",
                overflow: "hidden",
              }}>
                {/* Toolbar */}
                <div style={{
                  padding: "12px 16px",
                  borderBottom: "1px solid var(--p-color-border)",
                  background: "var(--p-color-bg-surface-secondary)",
                }}>
                  <Filters
                    queryValue={search}
                    queryPlaceholder="Search by name or type…"
                    onQueryChange={setSearch}
                    onQueryClear={() => setSearch("")}
                    filters={[
                      {
                        key: "status",
                        label: "Status",
                        filter: (
                          <ChoiceList
                            title="Status"
                            titleHidden
                            choices={[
                              { label: "Active", value: "ACTIVE" },
                              { label: "Draft", value: "DRAFT" },
                            ]}
                            selected={statusFilter}
                            onChange={setStatusFilter}
                            allowMultiple
                          />
                        ),
                        shortcut: true,
                      },
                    ]}
                    appliedFilters={appliedFilters}
                    onClearAll={() => { setSearch(""); setStatusFilter([]); }}
                  />
                </div>

                {/* Grid */}
                <div style={{ padding: "18px" }}>
                  {filtered.length === 0 ? (
                    <div style={{
                      display: "flex", flexDirection: "column",
                      alignItems: "center", justifyContent: "center",
                      padding: "60px 20px", gap: "12px",
                    }}>
                      <span style={{ fontSize: "36px", opacity: 0.3 }}>🔍</span>
                      <Text as="p" variant="bodyMd" fontWeight="semibold">No products found</Text>
                      <Text as="p" variant="bodySm" tone="subdued">Try adjusting your search or filters.</Text>
                      {(search || statusFilter.length > 0) && (
                        <button
                          onClick={() => { setSearch(""); setStatusFilter([]); }}
                          style={{
                            marginTop: "4px", background: "none",
                            border: "1px solid var(--p-color-border)",
                            borderRadius: "6px", padding: "6px 16px",
                            cursor: "pointer", fontSize: "13px", fontWeight: 500,
                            color: "var(--p-color-text)",
                          }}
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  ) : (
                    <div style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                      gap: "14px",
                    }}>
                      {filtered.map((p) => (
                        <ProductCard
                          key={p.id}
                          product={p}
                          isSelected={selectedProduct?.id === p.id}
                          onSelect={handleSelectProduct}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </Layout.Section>

      </Layout>
    </Page>
  );
}