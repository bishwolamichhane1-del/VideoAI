// app/routes/_app._index.tsx
import { type LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { data } from "react-router";
import { authenticate } from "../shopify.server";
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  InlineStack,
  Divider,
  Badge,
  Button,
  Box,
  InlineGrid,
  Icon,
} from "@shopify/polaris";
import {

  WandIcon,
  ImageIcon,
  StoreIcon,
  SparklesIcon,
} from "@shopify/polaris-icons";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;

  const res = await admin.graphql(`
    query {
      shop { name }
      productsCount { count }
    }
  `);
  const json = await res.json();
  const shopName = json.data?.shop?.name ?? shop;
  const productCount = json.data?.productsCount?.count ?? 0;

  return data({ shop, shopName, productCount });
};

export default function DashboardIndex() {
  const { shop, shopName, productCount } = useLoaderData<typeof loader>();

  const steps = [
    {
      number: "01",
      icon: StoreIcon,
      title: "Select a product",
      description: "Browse your full catalog. Pick any product and choose which image to anchor the video to.",
      bgColor: "#f0f7ff",
      accentColor: "#006fbb",
    },
    {
      number: "02",
      icon: WandIcon,
      title: "Craft your prompt",
      description: "Write a cinematic prompt yourself, or let Gemini 2.5 Flash auto-generate one.",
      bgColor: "#f6f0ff",
      accentColor: "#7c3aed",
    },
    {
      number: "03",
      title: "Generate the video",
      description: "Google Veo 3 renders a photorealistic 5-second product video in 60–120 seconds.",
      bgColor: "#fff0f3",
      accentColor: "#be123c",
    },
    {
      number: "04",
      icon: ImageIcon,
      title: "Publish to your store",
      description: "Download or push directly to the product's Shopify media gallery in one click.",
      bgColor: "#f0fff4",
      accentColor: "#065f46",
    },
  ];

  return (
    <Page>
      <Layout>

        {/* ── Hero ── */}
        <Layout.Section>
          <div
            style={{
              background: "linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%)",
              borderRadius: "16px",
              padding: "44px 48px",
              position: "relative",
              overflow: "hidden",
            }}
          >
            {/* Glow orbs */}
            <div style={{
              position: "absolute", top: "-60px", right: "-60px",
              width: "300px", height: "300px", borderRadius: "50%",
              background: "radial-gradient(circle, rgba(99,102,241,0.25) 0%, transparent 70%)",
              pointerEvents: "none",
            }} />
            <div style={{
              position: "absolute", bottom: "-40px", left: "30%",
              width: "200px", height: "200px", borderRadius: "50%",
              background: "radial-gradient(circle, rgba(52,211,153,0.15) 0%, transparent 70%)",
              pointerEvents: "none",
            }} />
            {/* Dot grid */}
            <div style={{
              position: "absolute", inset: 0,
              backgroundImage: "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
              backgroundSize: "28px 28px",
              pointerEvents: "none",
            }} />

            <div style={{ position: "relative", zIndex: 1 }}>
              {/* Pill badge */}
              <div style={{
                display: "inline-flex", alignItems: "center", gap: "6px",
                background: "rgba(99,102,241,0.2)",
                border: "1px solid rgba(99,102,241,0.45)",
                borderRadius: "999px", padding: "4px 14px",
                marginBottom: "18px",
              }}>
                <span style={{ fontSize: "12px" }}>✦</span>
                <Text as="span" variant="bodySm">
                  <span style={{ color: "#a5b4fc" }}>Analyse Brand and Generate videos</span>
                </Text>
              </div>

              <div style={{ marginBottom: "12px" }}>
                <Text as="h1" variant="headingXl">
                  <span style={{ color: "#fff", fontSize: "32px", lineHeight: 1.2 }}>
                    Product Video{" "}
                    <span style={{
                      background: "linear-gradient(90deg, #818cf8 0%, #34d399 100%)",
                      WebkitBackgroundClip: "text",
                      WebkitTextFillColor: "transparent",
                    }}>
                      Studio
                    </span>
                  </span>
                </Text>
              </div>

              <div style={{ maxWidth: "480px", marginBottom: "28px" }}>
                <Text as="p" variant="bodyLg">
                  <span style={{ color: "rgba(255,255,255,0.6)", lineHeight: 1.6 }}>
                    Turn static product images into cinematic videos and publish them
                    directly to your Shopify catalog — no editing software needed.
                  </span>
                </Text>
              </div>

              <InlineStack gap="300">
                <Button variant="primary" size="large" url="/app/generate">
                  Open Video Studio
                </Button>
                <div style={{
                  display: "inline-flex", alignItems: "center", gap: "8px",
                  color: "rgba(255,255,255,0.5)", fontSize: "14px",
                  paddingLeft: "4px",
                }}>
                  <span>No brand analysis required</span>
                </div>
              </InlineStack>
            </div>
          </div>
        </Layout.Section>

        {/* ── Stats row ── */}
        <Layout.Section>
          <InlineGrid columns={{ xs: 2, md: 4 }} gap="400">
            <Card>
              <BlockStack gap="050">
                <Text as="p" variant="bodySm" tone="subdued">Store name</Text>
                <Text as="p" variant="headingMd" fontWeight="bold" truncate>{shopName}</Text>
                <Text as="p" variant="bodySm" tone="subdued">{shop}</Text>
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="050">
                <Text as="p" variant="bodySm" tone="subdued">Products</Text>
                <Text as="p" variant="headingXl" fontWeight="bold">{productCount}</Text>
                <Text as="p" variant="bodySm" tone="subdued">in your catalog</Text>
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="050">
                <Text as="p" variant="bodySm" tone="subdued">Video model</Text>
                <InlineStack gap="200" blockAlign="center">
                  <Text as="p" variant="headingMd" fontWeight="bold">Veo 3</Text>
                  <Badge tone="success">Active</Badge>
                </InlineStack>
                <Text as="p" variant="bodySm" tone="subdued">Google DeepMind</Text>
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="050">
                <Text as="p" variant="bodySm" tone="subdued">Prompt engine</Text>
                <InlineStack gap="200" blockAlign="center">
                  <Text as="p" variant="headingMd" fontWeight="bold">Gemini</Text>
                  <Badge tone="success">Active</Badge>
                </InlineStack>
                <Text as="p" variant="bodySm" tone="subdued">2.5 Flash Lite</Text>
              </BlockStack>
            </Card>
          </InlineGrid>
        </Layout.Section>

        {/* ── How it works ── */}
        <Layout.Section>
          <BlockStack gap="400">
            <Text as="h2" variant="headingLg">How it works</Text>
            <InlineGrid columns={{ xs: 1, sm: 2, md: 4 }} gap="400">
              {steps.map((step) => (
                <div
                  key={step.number}
                  style={{
                    background: step.bgColor,
                    borderRadius: "12px",
                    padding: "20px",
                    border: `1px solid ${step.accentColor}20`,
                    position: "relative",
                    overflow: "hidden",
                  }}
                >
                  {/* Big step number watermark */}
                  <div style={{
                    position: "absolute", top: "8px", right: "14px",
                    fontSize: "36px", fontWeight: 900, lineHeight: 1,
                    color: `${step.accentColor}12`,
                    fontVariantNumeric: "tabular-nums",
                    userSelect: "none",
                  }}>
                    {step.number}
                  </div>

                  <BlockStack gap="300">
                    <div style={{
                      width: "36px", height: "36px", borderRadius: "8px",
                      background: `${step.accentColor}18`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      color: step.accentColor,
                    }}>
                      <Icon source={step.icon} />
                    </div>
                    <BlockStack gap="100">
                      <Text as="p" variant="bodyMd" fontWeight="semibold">{step.title}</Text>
                      <Text as="p" variant="bodySm" tone="subdued">{step.description}</Text>
                    </BlockStack>
                  </BlockStack>
                </div>
              ))}
            </InlineGrid>
          </BlockStack>
        </Layout.Section>

        {/* ── CTA + Requirements ── */}
        <Layout.Section>
          <InlineGrid columns={{ xs: 1, md: "3fr 2fr" }} gap="400">

            {/* CTA card — dark gradient */}
            <div style={{
              background: "linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)",
              borderRadius: "12px", padding: "28px 32px",
              position: "relative", overflow: "hidden",
            }}>
              <div style={{
                position: "absolute", bottom: "-30px", right: "-30px",
                width: "180px", height: "180px", borderRadius: "50%",
                background: "rgba(99,102,241,0.18)", pointerEvents: "none",
              }} />
              <BlockStack gap="400">
                <BlockStack gap="100">
                  <Text as="h2" variant="headingLg">
                    <span style={{ color: "#fff" }}>Ready to create?</span>
                  </Text>
                  <Text as="p" variant="bodySm">
                    <span style={{ color: "rgba(255,255,255,0.55)" }}>
                      Browse your catalog, pick a product, and generate your first
                      cinematic product video in under 2 minutes. Brand analysis is
                      optional — jump straight in.
                    </span>
                  </Text>
                </BlockStack>
                <div>
                  <Button variant="primary" url="/app/generate" size="large">
                    Open Video Studio →
                  </Button>
                </div>
              </BlockStack>
            </div>

            {/* Requirements card */}
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">Requirements</Text>
                <Divider />
                <BlockStack gap="250">
                  {[
                    { icon: "🔑", text: "Google AI API key with Veo 3 access" },
                    { icon: "🖼️", text: "Product images (JPEG or PNG)" },
                    { icon: "📐", text: "Output: 16:9, 5 seconds" },
                    { icon: "⏱️", text: "Generation: ~60–120 seconds" },
                    { icon: "🌐", text: "Public storefront for brand analysis" },
                  ].map((req) => (
                    <InlineStack key={req.text} gap="200" blockAlign="center">
                      <span style={{ fontSize: "15px", lineHeight: 1 }}>{req.icon}</span>
                      <Text as="p" variant="bodySm" tone="subdued">{req.text}</Text>
                    </InlineStack>
                  ))}
                </BlockStack>
              </BlockStack>
            </Card>

          </InlineGrid>
        </Layout.Section>

      </Layout>
    </Page>
  );
}